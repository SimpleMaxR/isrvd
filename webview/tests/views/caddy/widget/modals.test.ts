import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'

import { usePortal } from '@/stores'

import api from '@/service/api'

import { clearUpstreamTargetCache } from '@/helper/upstream-targets'

import BasicAuthEditModal from '@/views/caddy/widget/basic-auth-edit-modal.vue'
import CertDetailModal from '@/views/caddy/widget/cert-detail-modal.vue'
import RouteEditModal from '@/views/caddy/widget/route-edit-modal.vue'
import ServerEditModal from '@/views/caddy/widget/server-edit-modal.vue'
import { expectVueComponents } from '../../../support/component'

vi.mock('@/service/api', () => ({
    default: {
        caddyBasicAuthUserCreate: vi.fn(),
        caddyBasicAuthSnapshot: vi.fn(),
        caddyRouteSnapshot: vi.fn(),
        dockerContainerList: vi.fn(),
        dockerNetworkList: vi.fn(),
        swarmServiceList: vi.fn(),
        nodeContainerList: vi.fn(),
        nodeNetworkList: vi.fn(),
    },
}))

describe('views/caddy/widget', () => {
    it('exports Caddy edit widgets', () => {
        expectVueComponents([BasicAuthEditModal, CertDetailModal, RouteEditModal, ServerEditModal])
    })

    it.each(['setup', 'addUser'] as const)('submits the correct user creation payload in %s mode', async mode => {
        const pinia = createPinia()
        const portal = usePortal(pinia)
        vi.spyOn(portal, 'hasPerm').mockReturnValue(true)
        const notify = vi.spyOn(portal, 'showNotification').mockImplementation(() => undefined)
        const createUser = vi.spyOn(api, 'caddyBasicAuthUserCreate').mockResolvedValue({ success: true })
        vi.spyOn(api, 'caddyBasicAuthSnapshot').mockResolvedValue({ success: true, payload: { revision: 'r1', routes: [] } })
        vi.spyOn(api, 'caddyRouteSnapshot').mockResolvedValue({ success: true, payload: { revision: 'r1', routes: [{ index: 0 }] } })
        const wrapper = mount(BasicAuthEditModal, {
            props: { server: 'srv1' },
            global: { plugins: [pinia], mocks: { $t: (key: string) => key }, stubs: { Teleport: true } },
        })
        try {
            if (mode === 'setup') {
                await wrapper.vm.showSetup()
                await flushPromises()
                await wrapper.get('select').setValue('0')
            } else {
                wrapper.vm.showAddUser({ index: 0, revision: 'r1', name: 'route', realm: '', forwardHeader: 'X-Remote-User', users: [], handlers: [] })
                await flushPromises()
            }
            await wrapper.get('input[placeholder="请输入用户名"]').setValue(' alice ')
            await wrapper.get('input[type="password"]').setValue('password')
            await wrapper.get('button[aria-busy]').trigger('click')
            await flushPromises()
            expect(createUser).toHaveBeenCalledExactlyOnceWith(0, {
                username: 'alice', password: 'password', revision: 'r1', realm: undefined, forwardHeader: 'X-Remote-User',
            }, 'srv1')
            expect(notify).toHaveBeenCalledWith('success', mode === 'setup' ? '认证配置成功' : '账号 "{0}" 添加成功')
            expect(wrapper.emitted('success')).toHaveLength(1)
        } finally {
            wrapper.unmount()
        }
    })

    it('fills reverse_proxy upstream from a shared-overlay remote container in RouteEditModal', async () => {
        clearUpstreamTargetCache()
        const pinia = createPinia()
        const portal = usePortal(pinia)
        vi.spyOn(portal, 'hasPerm').mockReturnValue(true)
        portal.nodes = [
            { id: 'node-b-12345', name: '节点 B', status: 'active', hostname: 'host-b', os: 'linux', arch: 'amd64', createdAt: '', online: true, latency: 5, negotiated: true },
        ]
        vi.spyOn(api, 'caddyRouteSnapshot').mockResolvedValue({ success: true, payload: { revision: 'r1', routes: [] } })
        vi.spyOn(api, 'dockerContainerList').mockResolvedValue({ success: true, payload: [] })
        vi.spyOn(api, 'dockerNetworkList').mockResolvedValue({
            success: true,
            payload: [{ id: 'ov-shared', name: 'sdnet', driver: 'overlay', subnet: '10.0.1.0/24', scope: 'swarm' }],
        })
        vi.spyOn(api, 'swarmServiceList').mockResolvedValue({ success: true, payload: [] })
        vi.spyOn(api, 'nodeContainerList').mockResolvedValue({
            success: true,
            payload: [{ id: 'r1', name: 'caddy-target', image: 'app:1', state: 'running', status: 'Up', ports: ['9000:8081/tcp'], networks: ['sdnet'], created: 1 }],
        })
        vi.spyOn(api, 'nodeNetworkList').mockResolvedValue({
            success: true,
            payload: [{ id: 'ov-shared', name: 'sdnet', driver: 'overlay', subnet: '10.0.1.0/24', scope: 'swarm' }],
        })

        const wrapper = mount(RouteEditModal, {
            global: { plugins: [pinia], mocks: { $t: (key: string) => key }, stubs: { Teleport: true, CodeEditor: true } },
        })
        try {
            wrapper.vm.show(null)
            await flushPromises()
            await wrapper.get('input[role="combobox"]').trigger('focus')
            await wrapper.get('button.select-item-primary').trigger('click')
            const upstreamTextarea = wrapper.get<HTMLTextAreaElement>('textarea[placeholder="请输入上游地址"]')
            expect(upstreamTextarea.element.value).toBe('caddy-target:8081')
        } finally {
            wrapper.unmount()
            vi.restoreAllMocks()
        }
    })
})

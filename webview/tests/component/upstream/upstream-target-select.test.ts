import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import type { UpstreamTarget } from '@/helper/upstream-targets'

import UpstreamTargetSelect from '@/component/upstream/upstream-target-select.vue'
import { expectVueComponents } from '../../support/component'

const sampleTargets: UpstreamTarget[] = [
    {
        key: 'local:c1:sdnet',
        kind: 'local_container',
        selectable: true,
        host: 'nginx',
        defaultPort: '80',
        ports: [{ port: '80', proto: 'tcp' }],
        title: 'nginx',
        subtitle: 'running · c1',
        groupKey: 'local:sdnet',
        groupLabel: 'sdnet',
        groupColorKey: 'sdnet',
        state: 'running',
        conflict: true,
        searchText: 'nginx c1 sdnet',
    },
    {
        key: 'swarm:s1',
        kind: 'swarm_service',
        selectable: true,
        host: 'api-svc',
        defaultPort: '8080',
        ports: [{ port: '8080', proto: 'tcp' }],
        title: 'api-svc',
        subtitle: '2/2 · sdnet',
        groupKey: 'swarm',
        groupLabel: 'Swarm 服务',
        groupColorKey: 'swarm',
        searchText: 'api-svc s1 sdnet',
    },
    {
        key: 'remote:n2:r1',
        kind: 'remote_overlay',
        selectable: true,
        host: 'worker-b',
        defaultPort: '3000',
        ports: [{ port: '3000', proto: 'tcp' }],
        title: 'worker-b',
        subtitle: 'running · r1 · compose-app',
        groupKey: 'remote:n2',
        groupLabel: '节点 B · sdnet',
        groupColorKey: 'remote:n2',
        state: 'running',
        searchText: 'worker-b r1 节点 b sdnet compose-app',
    },
    {
        key: 'unreachable:n2:r2',
        kind: 'remote_unreachable',
        selectable: false,
        host: '',
        defaultPort: '',
        ports: [],
        title: 'isolated-db',
        subtitle: '节点 B',
        groupKey: 'unreachable:n2',
        groupLabel: '节点 B',
        groupColorKey: 'unreachable:n2',
        disabledReason: '未加入共享网络',
        searchText: 'isolated-db r2 节点 b',
    },
]

describe('component/upstream/upstream-target-select', () => {
    it('exports UpstreamTargetSelect', () => {
        expectVueComponents([UpstreamTargetSelect])
    })

    it('hides filter tabs when only a single source exists', async () => {
        const wrapper = mount(UpstreamTargetSelect, {
            props: { modelValue: '', targets: [sampleTargets[0]] },
            global: { mocks: { $t: (key: string) => key }, stubs: { Teleport: true } },
        })
        try {
            await wrapper.get('input[role="combobox"]').trigger('focus')
            expect(wrapper.findAll('button.btn-proto')).toHaveLength(0)
        } finally {
            wrapper.unmount()
        }
    })

    it('filters categories, shows conflict badge, keeps unreachable items collapsed and disabled, and emits selection', async () => {
        const wrapper = mount(UpstreamTargetSelect, {
            props: { modelValue: '', targets: sampleTargets },
            global: {
                mocks: {
                    $t: (key: string, ...args: Array<string | number>) =>
                        key.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? '')),
                },
                stubs: { Teleport: true },
            },
        })
        try {
            await wrapper.get('input[role="combobox"]').trigger('focus')
            expect(wrapper.findAll('button.btn-proto').map(b => b.text())).toEqual(['全部', '本机 1', 'Swarm 1', '其他节点 2'])
            expect(wrapper.text()).toContain('同名冲突')
            expect(wrapper.text()).toContain('不可直连的远程容器 (1)')
            expect(wrapper.text()).not.toContain('isolated-db')

            // 展开不可直连容器，确认是 disabled
            await wrapper.get('button[aria-expanded="false"]').trigger('click')
            expect(wrapper.text()).toContain('isolated-db')
            const disabledItem = wrapper.findAll('button.select-item[disabled]')
            expect(disabledItem).toHaveLength(1)
            expect(disabledItem[0].text()).toContain('未加入共享网络')

            // 切到「其他节点」并选择 worker-b
            await wrapper.findAll('button.btn-proto')[3].trigger('click')
            const remoteOption = wrapper.findAll('button.select-item-primary')
            expect(remoteOption).toHaveLength(1)
            await remoteOption[0].trigger('click')
            expect(wrapper.emitted('select-target')?.[0]?.[0]).toMatchObject({ host: 'worker-b', defaultPort: '3000' })
            expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['worker-b'])
        } finally {
            wrapper.unmount()
        }
    })
})

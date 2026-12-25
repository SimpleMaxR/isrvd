<script lang="ts">
import { Component, Prop, Vue, toNative } from 'vue-facing-decorator'

import { stringColor } from '@/helper/format'
import type { UpstreamTarget, UpstreamTargetFilter, UpstreamTargetKind } from '@/helper/upstream-targets'

import Combobox from '@/component/combobox.vue'

interface TargetGroup {
    key: string
    label: string
    colorKey: string
    icon: string
    items: UpstreamTarget[]
}

const FILTER_TABS: Array<{ value: UpstreamTargetFilter; label: string }> = [
    { value: 'all', label: '全部' },
    { value: 'local', label: '本机' },
    { value: 'swarm', label: 'Swarm' },
    { value: 'remote', label: '其他节点' },
    { value: 'portmap', label: '端口转发' },
]

@Component({
    components: { Combobox },
    emits: ['update:modelValue', 'select-target']
})
class UpstreamTargetSelect extends Vue {
    @Prop({ type: String, default: '' }) readonly modelValue!: string
    @Prop({ type: Array, default: () => [] }) readonly targets!: UpstreamTarget[]
    @Prop({ type: Boolean, default: false }) readonly remoteLoading!: boolean
    @Prop({ type: String, default: '请输入 Host（IP、容器名或服务名）' }) readonly placeholder!: string
    @Prop({ type: String, default: '' }) readonly ariaLabel!: string
    @Prop({ type: Boolean, default: false }) readonly disabled!: boolean

    activeFilter: UpstreamTargetFilter = 'all'
    showUnreachable = false
    groupColor = stringColor

    get selectableTargets(): UpstreamTarget[] {
        return this.targets.filter(t => t.selectable)
    }

    get unreachableTargets(): UpstreamTarget[] {
        return this.targets.filter(t => !t.selectable)
    }

    get visibleTabs(): Array<{ value: UpstreamTargetFilter; label: string; count?: number; loading?: boolean }> {
        const counts = {
            local: this.selectableTargets.filter(t => t.kind === 'local_container').length,
            swarm: this.selectableTargets.filter(t => t.kind === 'swarm_service').length,
            remote: this.targets.filter(t => t.kind === 'remote_overlay' || t.kind === 'remote_unreachable').length,
            portmap: this.selectableTargets.filter(t => t.kind === 'portmap').length,
        }
        const activeCategories = Object.values(counts).filter(count => count > 0).length
        if (activeCategories <= 1 && !this.remoteLoading) {
            return []
        }
        const tabs: Array<{ value: UpstreamTargetFilter; label: string; count?: number; loading?: boolean }> = [
            { value: 'all', label: FILTER_TABS[0].label },
        ]
        if (counts.local > 0) {
            tabs.push({ value: 'local', label: FILTER_TABS[1].label, count: counts.local })
        }
        if (counts.swarm > 0) {
            tabs.push({ value: 'swarm', label: FILTER_TABS[2].label, count: counts.swarm })
        }
        if (counts.remote > 0 || this.remoteLoading) {
            tabs.push({ value: 'remote', label: FILTER_TABS[3].label, count: counts.remote || undefined, loading: this.remoteLoading })
        }
        if (counts.portmap > 0) {
            tabs.push({ value: 'portmap', label: FILTER_TABS[4].label, count: counts.portmap })
        }
        return tabs
    }

    get effectiveFilter(): UpstreamTargetFilter {
        if (this.activeFilter === 'all') {
            return 'all'
        }
        if (this.visibleTabs.some(tab => tab.value === this.activeFilter)) {
            return this.activeFilter
        }
        return 'all'
    }

    matchesFilter(target: UpstreamTarget): boolean {
        const filter = this.effectiveFilter
        if (filter === 'all') {
            return true
        }
        if (filter === 'local') {
            return target.kind === 'local_container'
        }
        if (filter === 'swarm') {
            return target.kind === 'swarm_service'
        }
        if (filter === 'remote') {
            return target.kind === 'remote_overlay' || target.kind === 'remote_unreachable'
        }
        return target.kind === 'portmap'
    }

    matchesQuery(target: UpstreamTarget, query: string): boolean {
        if (!query) {
            return true
        }
        return target.searchText.includes(query)
    }

    matchingSelectable(query: string): UpstreamTarget[] {
        return this.selectableTargets.filter(t => this.matchesFilter(t) && this.matchesQuery(t, query))
    }

    matchingUnreachable(query: string): UpstreamTarget[] {
        if (this.effectiveFilter !== 'all' && this.effectiveFilter !== 'remote') {
            return []
        }
        return this.unreachableTargets.filter(t => this.matchesQuery(t, query))
    }

    iconFor(kind: UpstreamTargetKind): string {
        if (kind === 'swarm_service') {
            return 'fa-cubes'
        }
        if (kind === 'remote_overlay') {
            return 'fa-server'
        }
        if (kind === 'portmap') {
            return 'fa-shuffle'
        }
        return 'fa-cube'
    }

    groupedSelectable(query: string): TargetGroup[] {
        const groups = new Map<string, TargetGroup>()
        for (const target of this.matchingSelectable(query)) {
            let group = groups.get(target.groupKey)
            if (!group) {
                group = {
                    key: target.groupKey,
                    label: target.groupLabel,
                    colorKey: target.groupColorKey,
                    icon: this.iconFor(target.kind),
                    items: [],
                }
                groups.set(target.groupKey, group)
            }
            group.items.push(target)
        }
        return Array.from(groups.values())
    }

    portHint(target: UpstreamTarget): string {
        if (target.ports.length === 0) {
            return ''
        }
        if (target.ports.length === 1) {
            return `:${target.ports[0].port}`
        }
        return `:${target.ports[0].port} +${target.ports.length - 1}`
    }

    handleSelect(target: UpstreamTarget, select: (val: string) => void) {
        if (this.disabled || !target.selectable) {
            return
        }
        this.$emit('select-target', target)
        select(target.host)
    }

    isUnreachableExpanded(query: string): boolean {
        return this.showUnreachable || query.length > 0
    }
}

export default toNative(UpstreamTargetSelect)
</script>

<template>
  <Combobox
    :model-value="modelValue"
    :placeholder="$t(placeholder)"
    :aria-label="ariaLabel"
    :disabled="disabled"
    max-height="360px"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <template #hint-extra="{ query }">
      <span class="text-xs text-slate-400">{{ matchingSelectable(query.toLowerCase()).length }} {{ $t('个匹配') }}</span>
    </template>

    <template #default="{ query, select, isSelected, optionAttrs }">
      <div v-if="visibleTabs.length > 0" class="select-search-header flex-wrap gap-1.5" @mousedown.prevent>
        <button
          v-for="tab in visibleTabs"
          :key="tab.value"
          type="button"
          class="btn-proto text-xs px-2 py-1"
          :class="effectiveFilter === tab.value ? 'btn-proto-active' : 'btn-proto-inactive'"
          @click="activeFilter = tab.value"
        >
          {{ $t(tab.label) }}
          <span v-if="tab.count" class="ml-1 opacity-75">{{ tab.count }}</span>
          <i v-if="tab.loading" class="fas fa-spinner fa-spin ml-1 text-[10px]" aria-hidden="true"></i>
        </button>
      </div>

      <div v-for="group in groupedSelectable(query)" :key="group.key" class="select-group" :style="{ '--select-group-color': groupColor(group.colorKey) }">
        <div class="select-search-header">
          <i class="fas text-xs select-group-icon" :class="group.icon" aria-hidden="true"></i>
          <span class="text-xs font-semibold text-slate-600 truncate">{{ group.label === '默认' || group.label === 'Swarm 服务' || group.label === '端口转发' ? $t(group.label) : group.label }}</span>
          <span class="text-xs text-slate-400">{{ group.items.length }}</span>
        </div>
        <div class="select-list">
          <button
            v-for="target in group.items"
            :key="target.key"
            type="button"
            v-bind="optionAttrs(target.host, target.key)"
            class="select-item select-item-primary"
            :disabled="disabled"
            @click="handleSelect(target, select)"
          >
            <div class="row-icon select-item-icon shrink-0">
              <i class="fas text-xs" :class="iconFor(target.kind)" aria-hidden="true"></i>
            </div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="text-sm font-medium text-slate-700 truncate">{{ target.title }}</span>
                <span v-if="target.kind === 'swarm_service'" class="badge-xs badge-primary shrink-0">Swarm</span>
                <span v-if="target.conflict" class="badge-xs badge-warning shrink-0">{{ $t('同名冲突') }}</span>
              </div>
              <div class="text-xs text-slate-400 truncate">
                <i v-if="target.state === 'running'" class="fas fa-circle text-[6px] mr-1 text-emerald-500" aria-hidden="true"></i>
                <span>{{ target.subtitle }}</span>
                <span v-if="portHint(target)" class="ml-1 font-mono">{{ portHint(target) }}</span>
              </div>
            </div>
            <i v-if="isSelected(target.host)" class="fas fa-check text-primary-500 text-xs shrink-0" aria-hidden="true"></i>
          </button>
        </div>
      </div>

      <div v-if="matchingUnreachable(query).length > 0" class="select-group">
        <button
          type="button"
          class="select-search-header w-full text-left justify-between hover:bg-slate-100 transition-colors"
          :aria-expanded="isUnreachableExpanded(query)"
          @mousedown.prevent
          @click="showUnreachable = !showUnreachable"
        >
          <span class="flex items-center gap-2 text-xs font-medium text-slate-500 min-w-0">
            <i class="fas fa-circle-info text-xs shrink-0" aria-hidden="true"></i>
            <span class="truncate">{{ $t('不可直连的远程容器 ({0})', matchingUnreachable(query).length) }}</span>
          </span>
          <i class="fas text-[10px] text-slate-400 shrink-0" :class="isUnreachableExpanded(query) ? 'fa-chevron-up' : 'fa-chevron-down'" aria-hidden="true"></i>
        </button>
        <div v-if="isUnreachableExpanded(query)" class="select-list">
          <button
            v-for="target in matchingUnreachable(query)"
            :key="target.key"
            type="button"
            disabled
            class="select-item opacity-60 cursor-not-allowed"
          >
            <div class="row-icon bg-slate-100 text-slate-400 shrink-0">
              <i class="fas fa-cube text-xs" aria-hidden="true"></i>
            </div>
            <div class="flex-1 min-w-0">
              <div class="text-sm font-medium text-slate-500 truncate">{{ target.title }}</div>
              <div class="text-xs text-slate-400 truncate">{{ target.subtitle }}</div>
            </div>
            <span v-if="target.disabledReason" class="badge-xs badge-muted shrink-0">{{ $t(target.disabledReason) }}</span>
          </button>
        </div>
      </div>
    </template>

    <template #empty="{ query }">
      <div v-if="matchingSelectable(query.toLowerCase()).length === 0 && matchingUnreachable(query.toLowerCase()).length === 0" class="select-empty">
        <i class="fas fa-search select-empty-icon" aria-hidden="true"></i>
        <p class="empty-state-description">{{ selectableTargets.length === 0 ? $t('无可用上游目标') : $t('无匹配上游目标') }}</p>
      </div>
    </template>

    <template #footer>
      <div v-if="selectableTargets.length > 0 || remoteLoading" class="select-footer gap-2">
        <span class="text-xs text-slate-400">{{ $t('共') }} <strong class="text-slate-700">{{ selectableTargets.length }}</strong> {{ $t('个可选目标') }}</span>
        <span v-if="remoteLoading" class="text-xs text-slate-400 flex items-center gap-1.5">
          <i class="fas fa-spinner fa-spin text-[10px]" aria-hidden="true"></i>
          {{ $t('正在加载其他节点...') }}
        </span>
      </div>
    </template>
  </Combobox>
</template>

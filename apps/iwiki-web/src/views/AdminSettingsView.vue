<script setup lang="ts">
import { useAdminSettings } from '@/composables/admin/useAdminSettings';
import { normalizeAvatarUrl } from '@/utils/avatar';

const {
  wiki,
  loading,
  error,
  admins,
  registeredUsers,
  personalSpaces,
  flatSharedSpaces,
  parentSpaceOptions,
  ownerLabel,
  newAdminOAuthId,
  adminSaving,
  spaceForm,
  editingSpaceId,
  editSpaceForm,
  addAdmin,
  removeAdmin,
  createSpace,
  startEditSpace,
  saveSpace,
  deleteSpace,
  aiSettings,
  deepseekApiKey,
  mimoApiKey,
  aiSavingProvider,
  saveAiKey,
  clearAiKey,
  setModelEnabledForUsers,
  modelAccessSaving,
  ragSettings,
  siliconflowApiKey,
  embeddingModel,
  rerankModel,
  ragSaving,
  ragReindexLoading,
  saveRagSettings,
  clearRagKey,
  reindexRag,
  codeWikiQuota,
  codeWikiQuotaSaving,
  saveCodeWikiQuota,
  codeWikiUserFilter,
  codeWikiUserSavingId,
  codeWikiUserDraft,
  filteredCodeWikiUsers,
  saveCodeWikiUserQuota,
  clearCodeWikiUserQuota,
  codeWikiGitCred,
  codeWikiGiteeUsername,
  codeWikiGiteeSecret,
  codeWikiGitCredSaving,
  saveCodeWikiGitCredentials,
  clearCodeWikiGitCredentials,
  pageLookupId,
  pageLookup,
  pageLookupLoading,
  pageDeleteLoading,
  lookupPage,
  deletePageById,
} = useAdminSettings();
</script>

<template>
  <div class="iwiki-container iwiki-container--narrow admin-page iwiki-animate-in">
    <header class="admin-head">
      <div>
        <h1 class="admin-head__title">平台管理</h1>
        <p class="admin-head__desc">管理 OAuth 管理员、Wiki 空间与 AI 配置</p>
      </div>
    </header>

    <p v-if="error" class="admin-error">{{ error }}</p>
    <p v-if="loading" class="iwiki-empty">加载中…</p>

    <template v-else>
      <section class="admin-section iwiki-surface">
        <h2 class="iwiki-section-label">已登录用户</h2>
        <p class="admin-hint">
          通过 OAuth 登录过的用户及其系统内 ID，可用于添加管理员或排查权限问题。
        </p>

        <ul v-if="registeredUsers.length" class="admin-users">
          <li v-for="user in registeredUsers" :key="user.id" class="admin-users__item">
            <SlAvatar
              :name="user.name"
              :src="normalizeAvatarUrl(user.avatarUrl)"
              size="sm"
            />
            <div class="admin-users__main">
              <span class="admin-users__name">{{ user.name }}</span>
              <span class="admin-users__meta">
                用户 ID：<code>{{ user.id }}</code>
                <template v-if="user.oauthId"> · OAuth ID：{{ user.oauthId }}</template>
                <template v-if="user.email"> · {{ user.email }}</template>
              </span>
            </div>
          </li>
        </ul>
        <p v-else class="iwiki-empty">暂无已登录用户</p>
      </section>

      <section class="admin-section iwiki-surface">
        <h2 class="iwiki-section-label">平台管理员</h2>
        <p class="admin-hint">按 SSE Market OAuth 用户 ID 添加管理员，对方登录后即可获得管理权限。</p>

        <ul v-if="admins.length" class="admin-list">
          <li v-for="admin in admins" :key="admin.oauthId" class="admin-list__item">
            <div class="admin-list__main">
              <SlAvatar
                :name="admin.name ?? admin.oauthId"
                :src="normalizeAvatarUrl(admin.avatarUrl)"
                size="sm"
              />
              <div>
                <span class="admin-list__name">{{ admin.name ?? '尚未登录过' }}</span>
                <span class="admin-list__meta">OAuth ID：{{ admin.oauthId }}</span>
              </div>
            </div>
            <SlButton
              size="sm"
              variant="secondary"
              :disabled="adminSaving"
              @click="removeAdmin(admin.oauthId)"
            >
              移除
            </SlButton>
          </li>
        </ul>
        <p v-else class="iwiki-empty">暂无管理员</p>

        <form class="admin-form" @submit.prevent="addAdmin">
          <SlInput v-model="newAdminOAuthId" placeholder="OAuth 用户 ID，如 561" />
          <SlButton type="submit" size="sm" :disabled="adminSaving || !newAdminOAuthId.trim()">
            添加管理员
          </SlButton>
        </form>
      </section>

      <section v-if="aiSettings" class="admin-section iwiki-surface">
        <h2 class="iwiki-section-label">AI 问答</h2>
        <p class="admin-hint">
          分别配置 DeepSeek 与 MiMo 的 API Key。用户可在 AI 对话框中选择已配置的模型。
        </p>

        <div class="admin-ai-status">
          <span
            class="admin-ai-status__dot"
            :class="aiSettings.configured ? 'admin-ai-status__dot--ok' : 'admin-ai-status__dot--off'"
          />
          <span v-if="aiSettings.configured">至少一个模型可用</span>
          <span v-else>尚未配置任何模型</span>
        </div>

        <div class="admin-ai-provider">
          <h3 class="admin-ai-provider__title">DeepSeek</h3>
          <div class="admin-ai-status admin-ai-status--sub">
            <span
              class="admin-ai-status__dot"
              :class="aiSettings.providers.deepseek.configured ? 'admin-ai-status__dot--ok' : 'admin-ai-status__dot--off'"
            />
            <span v-if="aiSettings.providers.deepseek.configured">
              已配置
              <template v-if="aiSettings.providers.deepseek.maskedKey">
                （{{ aiSettings.providers.deepseek.maskedKey }}）
              </template>
              <span v-if="aiSettings.providers.deepseek.source === 'env'" class="admin-ai-status__tag">来自 .env</span>
            </span>
            <span v-else>未配置</span>
          </div>
          <p v-if="aiSettings.providers.deepseek.envLocked" class="admin-hint admin-hint--warn">
            当前由环境变量 <code>DEEPSEEK_API_KEY</code> 提供。
          </p>
          <form v-else class="admin-form admin-form--stack" @submit.prevent="saveAiKey('deepseek')">
            <SlInput
              v-model="deepseekApiKey"
              type="password"
              placeholder="sk-xxxxxxxx（DeepSeek API Key）"
              autocomplete="off"
            />
            <div class="admin-form__actions">
              <SlButton type="submit" size="sm" :disabled="aiSavingProvider === 'deepseek' || !deepseekApiKey.trim()">
                保存 DeepSeek Key
              </SlButton>
              <SlButton
                v-if="aiSettings.providers.deepseek.source === 'database'"
                type="button"
                size="sm"
                variant="secondary"
                :disabled="aiSavingProvider === 'deepseek'"
                @click="clearAiKey('deepseek')"
              >
                清除
              </SlButton>
            </div>
          </form>
        </div>

        <div class="admin-ai-provider">
          <h3 class="admin-ai-provider__title">MiMo（OpenAI 兼容）</h3>
          <p class="admin-hint">
            Base URL：<code>{{ aiSettings.providers.mimo.baseUrl }}</code>
            · 请求路径：<code>{{ aiSettings.providers.mimo.baseUrl }}/chat/completions</code>
            <br />
            模型：<code>mimo-v2.5-pro</code>、<code>mimo-v2.5</code>
          </p>
          <div class="admin-ai-status admin-ai-status--sub">
            <span
              class="admin-ai-status__dot"
              :class="aiSettings.providers.mimo.configured ? 'admin-ai-status__dot--ok' : 'admin-ai-status__dot--off'"
            />
            <span v-if="aiSettings.providers.mimo.configured">
              已配置
              <template v-if="aiSettings.providers.mimo.maskedKey">
                （{{ aiSettings.providers.mimo.maskedKey }}）
              </template>
              <span v-if="aiSettings.providers.mimo.source === 'env'" class="admin-ai-status__tag">来自 .env</span>
            </span>
            <span v-else>未配置</span>
          </div>
          <p v-if="aiSettings.providers.mimo.envLocked" class="admin-hint admin-hint--warn">
            当前由环境变量 <code>MIMO_API_KEY</code> 提供。
          </p>
          <form v-else class="admin-form admin-form--stack" @submit.prevent="saveAiKey('mimo')">
            <SlInput
              v-model="mimoApiKey"
              type="password"
              placeholder="MiMo API Key"
              autocomplete="off"
            />
            <div class="admin-form__actions">
              <SlButton type="submit" size="sm" :disabled="aiSavingProvider === 'mimo' || !mimoApiKey.trim()">
                保存 MiMo Key
              </SlButton>
              <SlButton
                v-if="aiSettings.providers.mimo.source === 'database'"
                type="button"
                size="sm"
                variant="secondary"
                :disabled="aiSavingProvider === 'mimo'"
                @click="clearAiKey('mimo')"
              >
                清除
              </SlButton>
            </div>
          </form>
        </div>

        <div v-if="aiSettings.models?.length" class="admin-ai-provider">
          <h3 class="admin-ai-provider__title">普通用户可用模型</h3>
          <p class="admin-hint">
            关闭后普通用户在 AI 对话与 CodeWiki 中不可见、不可选；平台管理员始终可用。
          </p>
          <ul class="admin-model-access">
            <li v-for="m in aiSettings.models" :key="m.id" class="admin-model-access__item">
              <div class="admin-model-access__main">
                <span class="admin-model-access__name">{{ m.label }}</span>
                <span class="admin-model-access__meta">
                  <code>{{ m.id }}</code>
                  · {{ m.provider }}
                  <template v-if="!m.configured"> · 未配置 Key</template>
                </span>
              </div>
              <label class="admin-model-access__switch">
                <input
                  type="checkbox"
                  :checked="m.enabledForUsers"
                  :disabled="modelAccessSaving"
                  @change="
                    setModelEnabledForUsers(
                      m.id,
                      ($event.target as HTMLInputElement).checked
                    )
                  "
                />
                <span>{{ m.enabledForUsers ? '对用户开放' : '仅管理员' }}</span>
              </label>
            </li>
          </ul>
        </div>
      </section>

      <section v-if="ragSettings" class="admin-section iwiki-surface">
        <h2 class="iwiki-section-label">RAG 知识库检索</h2>
        <p class="admin-hint">
          使用 SiliconFlow Embedding + Rerank 增强 AI 问答。API Key 可通过 .env 或下方配置；Embedding / Rerank 模型可更换。
        </p>

        <div class="admin-ai-status">
          <span
            class="admin-ai-status__dot"
            :class="ragSettings.configured ? 'admin-ai-status__dot--ok' : 'admin-ai-status__dot--off'"
          />
          <span v-if="ragSettings.configured">
            向量检索已启用 · 已索引 {{ ragSettings.indexedChunks }} 个片段
          </span>
          <span v-else>未配置 SiliconFlow Key，AI 将使用关键词检索</span>
        </div>

        <p class="admin-hint">
          API 地址：<code>{{ ragSettings.apiBaseUrl }}</code>
        </p>

        <div class="admin-ai-status admin-ai-status--sub">
          <span
            class="admin-ai-status__dot"
            :class="ragSettings.configured ? 'admin-ai-status__dot--ok' : 'admin-ai-status__dot--off'"
          />
          <span v-if="ragSettings.configured">
            已配置
            <template v-if="ragSettings.maskedKey">（{{ ragSettings.maskedKey }}）</template>
            <span v-if="ragSettings.source === 'env'" class="admin-ai-status__tag">来自 .env</span>
          </span>
          <span v-else>未配置 API Key</span>
        </div>

        <p v-if="ragSettings.envLocked" class="admin-hint admin-hint--warn">
          当前由环境变量 <code>SILICONFLOW_API_KEY</code> 提供。
        </p>

        <form v-else class="admin-form admin-form--stack" @submit.prevent="saveRagSettings">
          <SlInput
            v-model="siliconflowApiKey"
            type="password"
            placeholder="SiliconFlow API Key"
            autocomplete="off"
          />
          <div class="admin-form__actions">
            <SlButton type="submit" size="sm" :disabled="ragSaving || !siliconflowApiKey.trim()">
              保存 API Key
            </SlButton>
            <SlButton
              v-if="ragSettings.source === 'database'"
              type="button"
              size="sm"
              variant="secondary"
              :disabled="ragSaving"
              @click="clearRagKey"
            >
              清除 Key
            </SlButton>
          </div>
        </form>

        <form class="admin-form admin-form--stack admin-ai-provider" @submit.prevent="saveRagSettings">
          <SlInput
            v-model="embeddingModel"
            label="Embedding 模型"
            placeholder="BAAI/bge-m3"
          />
          <SlInput
            v-model="rerankModel"
            label="Rerank 模型"
            placeholder="BAAI/bge-reranker-v2-m3"
          />
          <div class="admin-form__actions">
            <SlButton type="submit" size="sm" :disabled="ragSaving">保存模型配置</SlButton>
            <SlButton
              type="button"
              size="sm"
              variant="secondary"
              :disabled="ragReindexLoading || !ragSettings.configured"
              @click="reindexRag"
            >
              {{ ragReindexLoading ? '重建中…' : '重建全部索引' }}
            </SlButton>
          </div>
        </form>
      </section>

      <section class="admin-section iwiki-surface">
        <h2 class="iwiki-section-label">CodeWiki 配额</h2>
        <p class="admin-hint">
          普通用户默认上限如下；平台管理员不受限制。可为单个用户单独设置上限。
        </p>
        <form class="admin-form" @submit.prevent="saveCodeWikiQuota">
          <SlInput
            :model-value="String(codeWikiQuota)"
            label="默认每用户上限"
            type="number"
            @update:model-value="codeWikiQuota = Number($event) || 1"
          />
          <SlButton type="submit" size="sm" :disabled="codeWikiQuotaSaving">
            {{ codeWikiQuotaSaving ? '保存中…' : '保存默认配额' }}
          </SlButton>
        </form>

        <div class="admin-cw-users">
          <div class="admin-cw-users__head">
            <h3 class="admin-cw-users__title">按用户调整</h3>
            <SlInput
              v-model="codeWikiUserFilter"
              placeholder="搜索姓名 / 邮箱"
            />
          </div>
          <ul v-if="filteredCodeWikiUsers.length" class="admin-cw-users__list">
            <li
              v-for="u in filteredCodeWikiUsers"
              :key="u.userId"
              class="admin-cw-users__item"
            >
              <div class="admin-cw-users__main">
                <span class="admin-cw-users__name">
                  {{ u.name }}
                  <span v-if="u.isAdmin" class="admin-cw-users__badge">管理员</span>
                  <span v-else-if="u.hasOverride" class="admin-cw-users__badge admin-cw-users__badge--override">
                    专属
                  </span>
                </span>
                <span class="admin-cw-users__meta">
                  已用 {{ u.used }}
                  <template v-if="u.unlimited"> · 无限制</template>
                  <template v-else> · 上限 {{ u.quota }}</template>
                  <template v-if="u.email"> · {{ u.email }}</template>
                </span>
              </div>
              <div v-if="!u.unlimited" class="admin-cw-users__edit">
                <SlInput
                  :model-value="codeWikiUserDraft[u.userId] ?? ''"
                  type="number"
                  class="admin-cw-users__input"
                  @update:model-value="codeWikiUserDraft[u.userId] = String($event ?? '')"
                />
                <SlButton
                  size="sm"
                  :disabled="codeWikiUserSavingId === u.userId"
                  @click="saveCodeWikiUserQuota(u.userId)"
                >
                  {{ codeWikiUserSavingId === u.userId ? '…' : '设为专属' }}
                </SlButton>
                <SlButton
                  v-if="u.hasOverride"
                  size="sm"
                  variant="secondary"
                  :disabled="codeWikiUserSavingId === u.userId"
                  @click="clearCodeWikiUserQuota(u.userId)"
                >
                  恢复默认
                </SlButton>
              </div>
              <span v-else class="admin-cw-users__unlimited">无需配额</span>
            </li>
          </ul>
          <p v-else class="iwiki-empty">没有匹配的用户</p>
        </div>
      </section>

      <section class="admin-section iwiki-surface">
        <h2 class="iwiki-section-label">CodeWiki 源码拉取账号</h2>
        <p class="admin-hint">
          公开仓一般无需配置（走 Git 协议匿名浅克隆）。配置后可用于私有仓、或匿名失败时的鉴权重试；后续也可扩展为 Fork 后再拉。
          推荐填写 Gitee「私人令牌」而非登录密码。
        </p>
        <div class="admin-ai-status admin-ai-status--sub">
          <span
            class="admin-ai-status__dot"
            :class="codeWikiGitCred?.configured ? 'admin-ai-status__dot--ok' : 'admin-ai-status__dot--off'"
          />
          <span v-if="codeWikiGitCred?.configured">
            已配置 · {{ codeWikiGitCred.username }}
            <template v-if="codeWikiGitCred.maskedSecret">
              （{{ codeWikiGitCred.maskedSecret }}）
            </template>
            <span v-if="codeWikiGitCred.source === 'env'" class="admin-ai-status__tag">来自 .env</span>
          </span>
          <span v-else>未配置</span>
        </div>
        <p v-if="codeWikiGitCred?.envLocked" class="admin-hint admin-hint--warn">
          当前由环境变量 <code>CODE_WIKI_GITEE_USERNAME</code> /
          <code>CODE_WIKI_GITEE_TOKEN</code> 提供。
        </p>
        <form
          v-else
          class="admin-form admin-form--stack"
          @submit.prevent="saveCodeWikiGitCredentials"
        >
          <SlInput
            v-model="codeWikiGiteeUsername"
            placeholder="Gitee 用户名"
            autocomplete="off"
          />
          <SlInput
            v-model="codeWikiGiteeSecret"
            type="password"
            placeholder="密码或私人令牌"
            autocomplete="off"
          />
          <div class="admin-form__actions">
            <SlButton
              type="submit"
              size="sm"
              :disabled="
                codeWikiGitCredSaving ||
                !codeWikiGiteeUsername.trim() ||
                !codeWikiGiteeSecret.trim()
              "
            >
              {{ codeWikiGitCredSaving ? '保存中…' : '保存 Gitee 账号' }}
            </SlButton>
            <SlButton
              v-if="codeWikiGitCred?.source === 'database'"
              type="button"
              size="sm"
              variant="secondary"
              :disabled="codeWikiGitCredSaving"
              @click="clearCodeWikiGitCredentials"
            >
              清除
            </SlButton>
          </div>
        </form>
      </section>

      <section class="admin-section iwiki-surface">
        <h2 class="iwiki-section-label">删除文档</h2>
        <p class="admin-hint">
          输入文档 ID（如 <code>page-xxxxxxxx</code>）查询后删除。若存在子文档，将一并删除。
        </p>

        <form class="admin-form" @submit.prevent="lookupPage">
          <SlInput v-model="pageLookupId" placeholder="文档 ID，如 page-abc12345" />
          <SlButton type="submit" size="sm" :disabled="pageLookupLoading || !pageLookupId.trim()">
            {{ pageLookupLoading ? '查询中…' : '查询' }}
          </SlButton>
        </form>

        <div v-if="pageLookup" class="admin-page-preview">
          <div class="admin-page-preview__main">
            <span class="admin-page-preview__title">{{ pageLookup.page.title }}</span>
            <span class="admin-page-preview__meta">
              ID：{{ pageLookup.page.id }} · 空间：{{ pageLookup.space.name }}
            </span>
            <span v-if="pageLookup.childCount" class="admin-page-preview__warn">
              含 {{ pageLookup.childCount }} 篇子文档，删除时将一并移除
            </span>
          </div>
          <SlButton
            size="sm"
            variant="secondary"
            :disabled="pageDeleteLoading"
            @click="deletePageById"
          >
            {{ pageDeleteLoading ? '删除中…' : '删除文档' }}
          </SlButton>
        </div>
      </section>

      <section class="admin-section iwiki-surface">
        <h2 class="iwiki-section-label">Wiki 空间</h2>
        <p class="admin-hint">
          共享空间支持层级结构；用户个人空间为系统自动创建，不可删除或在此编辑。
        </p>

        <form class="admin-form admin-form--stack admin-block" @submit.prevent="createSpace">
          <h3 class="admin-block__title">新建共享空间</h3>
          <SlInput v-model="spaceForm.name" placeholder="空间名称" />
          <SlInput v-model="spaceForm.description" placeholder="描述（可选）" />
          <label v-if="parentSpaceOptions.length" class="admin-select-wrap">
            <span class="admin-select-wrap__label">父空间（可选）</span>
            <select v-model="spaceForm.parentId" class="admin-select">
              <option value="">顶级空间</option>
              <option v-for="opt in parentSpaceOptions" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </label>
          <SlButton type="submit" size="sm" :disabled="!spaceForm.name.trim()">创建空间</SlButton>
        </form>

        <div v-if="flatSharedSpaces.length" class="admin-space-group">
          <h3 class="admin-space-group__title">共享空间</h3>
          <ul class="admin-spaces">
            <li
              v-for="{ space, depth } in flatSharedSpaces"
              :key="space.id"
              class="admin-space"
              :style="{ paddingLeft: `${depth * 1.25}rem` }"
            >
              <div v-if="editingSpaceId === space.id" class="admin-form admin-form--stack admin-space__edit">
                <SlInput v-model="editSpaceForm.name" placeholder="空间名称" />
                <SlInput v-model="editSpaceForm.description" placeholder="描述" />
                <div class="admin-form__actions">
                  <SlButton size="sm" @click="saveSpace">保存</SlButton>
                  <SlButton size="sm" variant="secondary" @click="editingSpaceId = null">取消</SlButton>
                </div>
              </div>
              <template v-else>
                <div class="admin-space__main">
                  <span v-if="depth > 0" class="admin-space__branch">↳</span>
                  <div>
                    <span class="admin-space__name">{{ space.name }}</span>
                    <span class="admin-space__meta">
                      {{ wiki.visibilityLabel(space.visibility) }}
                      <template v-if="space.description"> · {{ space.description }}</template>
                      · ID：{{ space.id }}
                    </span>
                  </div>
                </div>
                <div class="admin-form__actions">
                  <SlButton size="sm" variant="secondary" @click="startEditSpace(space)">编辑</SlButton>
                  <SlButton size="sm" variant="secondary" @click="deleteSpace(space.id)">删除</SlButton>
                </div>
              </template>
            </li>
          </ul>
        </div>
        <p v-else class="iwiki-empty">暂无共享空间，可在上方创建</p>

        <div v-if="personalSpaces.length" class="admin-space-group">
          <h3 class="admin-space-group__title">用户个人空间</h3>
          <p class="admin-hint admin-hint--inline">个人默认空间受保护，管理员不可删除或编辑。</p>
          <ul class="admin-spaces admin-spaces--personal">
            <li v-for="space in personalSpaces" :key="space.id" class="admin-space admin-space--locked">
              <div class="admin-space__main">
                <div>
                  <span class="admin-space__name">{{ space.name }}</span>
                  <span class="admin-space__meta">
                    所属：{{ ownerLabel(space) }}
                    · 用户 ID：{{ space.ownerId }}
                    · {{ wiki.visibilityLabel(space.visibility) }}
                  </span>
                </div>
              </div>
              <span class="admin-space__badge">受保护</span>
            </li>
          </ul>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.admin-page { padding-bottom: 2rem; }
.admin-head { margin-bottom: 1.5rem; }
.admin-head__title {
  font-size: 1.375rem;
  font-weight: 700;
  margin: 0 0 0.25rem;
}
.admin-head__desc {
  margin: 0;
  font-size: 0.875rem;
  color: var(--iwiki-muted-fg);
}
.admin-error {
  padding: 0.75rem 1rem;
  margin-bottom: 1rem;
  border-radius: var(--iwiki-radius);
  background: #fef2f2;
  color: #dc2626;
  font-size: 0.875rem;
}
.admin-section {
  padding: 1.25rem 1.375rem;
  margin-bottom: 1.25rem;
}
.admin-hint {
  margin: 0 0 1rem;
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
}
.admin-hint--warn {
  color: #b45309;
  background: #fffbeb;
  padding: 0.625rem 0.75rem;
  border-radius: var(--iwiki-radius);
}
.admin-hint--warn code {
  font-size: 0.75rem;
}
.admin-ai-status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.875rem;
  font-size: 0.875rem;
}
.admin-ai-status__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  flex-shrink: 0;
}
.admin-ai-status__dot--ok { background: #059669; }
.admin-ai-status__dot--off { background: #d1d5db; }
.admin-ai-status__tag {
  margin-left: 0.375rem;
  font-size: 0.6875rem;
  color: var(--iwiki-muted-fg);
}
.admin-ai-provider {
  margin-top: 1.25rem;
  padding-top: 1.25rem;
  border-top: 1px solid var(--iwiki-border-subtle);
}
.admin-ai-provider__title {
  margin: 0 0 0.625rem;
  font-size: 0.875rem;
  font-weight: 600;
}
.admin-model-access {
  list-style: none;
  margin: 0.75rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.admin-model-access__item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: 8px;
}
.admin-model-access__main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.admin-model-access__name {
  font-size: 0.875rem;
  font-weight: 600;
}
.admin-model-access__meta {
  font-size: 0.75rem;
  color: var(--iwiki-text-muted);
}
.admin-model-access__switch {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8125rem;
  cursor: pointer;
  user-select: none;
}
.admin-ai-status--sub {
  margin-bottom: 0.625rem;
}
.admin-list {
  list-style: none;
  margin: 0 0 1rem;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.admin-list__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.625rem 0;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.admin-list__main {
  display: flex;
  align-items: center;
  gap: 0.625rem;
}
.admin-list__name {
  display: block;
  font-size: 0.875rem;
  font-weight: 600;
}
.admin-list__meta {
  display: block;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.admin-users {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.admin-users__item {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.625rem 0;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.admin-users__main { min-width: 0; }
.admin-users__name {
  display: block;
  font-size: 0.875rem;
  font-weight: 600;
}
.admin-users__meta {
  display: block;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
  word-break: break-all;
}
.admin-users__meta code {
  font-size: 0.6875rem;
}
.admin-cw-users {
  margin-top: 1.25rem;
  padding-top: 1.25rem;
  border-top: 1px solid var(--iwiki-border-subtle);
}
.admin-cw-users__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}
.admin-cw-users__title {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
}
.admin-cw-users__list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 22rem;
  overflow: auto;
}
.admin-cw-users__item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.625rem 0;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.admin-cw-users__main { min-width: 0; flex: 1; }
.admin-cw-users__name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  font-size: 0.875rem;
  font-weight: 600;
}
.admin-cw-users__badge {
  font-size: 0.6875rem;
  font-weight: 500;
  color: var(--iwiki-muted-fg);
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: 0.25rem;
  padding: 0.0625rem 0.375rem;
}
.admin-cw-users__badge--override {
  color: #b45309;
  border-color: #fcd34d;
}
.admin-cw-users__meta {
  display: block;
  margin-top: 0.125rem;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.admin-cw-users__edit {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
}
.admin-cw-users__input {
  width: 5.5rem;
}
.admin-cw-users__unlimited {
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.admin-form {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: flex-end;
}
.admin-form--stack {
  flex-direction: column;
  align-items: stretch;
}
.admin-form__actions {
  display: flex;
  gap: 0.375rem;
}
.admin-block {
  margin-bottom: 1.25rem;
  padding-bottom: 1.25rem;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.admin-block__title {
  margin: 0 0 0.625rem;
  font-size: 0.875rem;
  font-weight: 600;
}
.admin-spaces {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.admin-space {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  padding: 0.625rem 0;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.admin-space--locked {
  opacity: 0.92;
}
.admin-space__edit {
  flex: 1;
}
.admin-space__branch {
  color: var(--iwiki-muted-fg);
  margin-right: 0.375rem;
  flex-shrink: 0;
}
.admin-space__badge {
  flex-shrink: 0;
  font-size: 0.6875rem;
  font-weight: 600;
  color: #6b7280;
  background: var(--iwiki-muted);
  padding: 0.1875rem 0.5rem;
  border-radius: 999px;
}
.admin-space-group {
  margin-top: 1.25rem;
}
.admin-space-group__title {
  margin: 0 0 0.625rem;
  font-size: 0.875rem;
  font-weight: 600;
}
.admin-hint--inline {
  margin: 0 0 0.625rem;
}
.admin-spaces--personal {
  margin-top: 0.25rem;
}
.admin-select-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}
.admin-select-wrap__label {
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
}
.admin-select {
  width: 100%;
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius);
  font-size: 0.875rem;
  background: var(--iwiki-bg);
  color: inherit;
}
.admin-space__main {
  display: flex;
  align-items: flex-start;
  gap: 0.25rem;
  min-width: 0;
}
.admin-space__name {
  display: block;
  font-size: 0.875rem;
  font-weight: 500;
}
.admin-space__meta {
  display: block;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.admin-page-preview {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-top: 0.875rem;
  padding: 0.875rem 1rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius);
  background: var(--iwiki-muted);
}
.admin-page-preview__title {
  display: block;
  font-size: 0.9375rem;
  font-weight: 600;
  margin-bottom: 0.25rem;
}
.admin-page-preview__meta {
  display: block;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.admin-page-preview__warn {
  display: block;
  margin-top: 0.375rem;
  font-size: 0.75rem;
  color: #b45309;
}
.admin-hint code {
  font-size: 0.75rem;
}
</style>

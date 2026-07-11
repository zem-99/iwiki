<script setup lang="ts">
import { computed, ref } from 'vue';
import { useWikiStore, type WikiPage } from '@/stores/wiki';

const props = defineProps<{ page: WikiPage }>();

const wiki = useWikiStore();

const showModal = ref(false);
const message = ref('');
const submitting = ref(false);
const error = ref('');
const remindState = ref<'idle' | 'sending' | 'sent'>('idle');
const remindError = ref('');

const pendingRequest = computed(() => wiki.getEditRequestForPage(props.page.id));

async function submitRequest() {
  submitting.value = true;
  error.value = '';
  try {
    await wiki.requestAccess(props.page.id, { type: 'edit', message: message.value.trim() });
    showModal.value = false;
    message.value = '';
  } catch (e) {
    error.value = e instanceof Error ? e.message : '申请失败';
  } finally {
    submitting.value = false;
  }
}

async function sendRemind() {
  const req = pendingRequest.value;
  if (!req || remindState.value === 'sending') return;
  remindState.value = 'sending';
  remindError.value = '';
  try {
    await wiki.remindAccessRequest(req.id);
    remindState.value = 'sent';
    setTimeout(() => {
      remindState.value = 'idle';
    }, 3000);
  } catch (e) {
    remindError.value = e instanceof Error ? e.message : '发送失败';
    remindState.value = 'idle';
  }
}
</script>

<template>
  <div class="edit-req">
    <template v-if="pendingRequest">
      <span class="edit-req__pending">编辑申请审批中</span>
      <SlButton
        size="sm"
        variant="secondary"
        :disabled="remindState === 'sending'"
        @click="sendRemind"
      >
        {{ remindState === 'sending' ? '发送中…' : remindState === 'sent' ? '已发送提醒' : '发送邮件提醒' }}
      </SlButton>
      <span v-if="remindError" class="edit-req__error">{{ remindError }}</span>
    </template>
    <SlButton v-else size="sm" variant="secondary" @click="showModal = true">
      申请编辑
    </SlButton>

    <SlModal v-model="showModal" title="申请编辑权限" width="420px">
      <p class="edit-req__modal-text">
        将向文档创建人 <strong>{{ page.editor }}</strong> 与平台管理员发送
        <strong>{{ page.title }}</strong> 的编辑权限申请。
      </p>
      <SlTextarea
        v-model="message"
        label="留言（可选）"
        placeholder="说明申请原因，便于审批人处理"
        :rows="3"
      />
      <SlAlert v-if="error" variant="error" class="edit-req__alert">{{ error }}</SlAlert>
      <template #footer>
        <SlButton variant="secondary" :disabled="submitting" @click="showModal = false">取消</SlButton>
        <SlButton :disabled="submitting" @click="submitRequest">
          {{ submitting ? '提交中…' : '提交申请' }}
        </SlButton>
      </template>
    </SlModal>
  </div>
</template>

<style scoped>
.edit-req {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.edit-req__pending {
  font-size: 0.75rem;
  color: #b45309;
  background: #fef3c7;
  padding: 0.25rem 0.625rem;
  border-radius: 999px;
  white-space: nowrap;
}
.edit-req__error {
  font-size: 0.75rem;
  color: #dc2626;
}
.edit-req__modal-text {
  margin: 0 0 0.75rem;
  font-size: 0.875rem;
  line-height: 1.6;
}
.edit-req__alert {
  margin-top: 0.75rem;
}
</style>

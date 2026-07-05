import { appFullUrl } from '@/utils/app-path';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore, type AccessRequest } from '@/stores/wiki';
import { useAuthStore } from '@/stores/auth';
import { useStartNewDocument } from '@/composables/wiki/useStartNewDocument';
import { excerptContent } from '@/utils/format';

export function useProfilePage() {
  const route = useRoute();
  const router = useRouter();
  const wiki = useWikiStore();
  const auth = useAuthStore();
  const { startNewDocument } = useStartNewDocument();
  const activeTab = ref<'requests' | 'approvals'>(
    route.query.tab === 'approvals' ? 'approvals' : 'requests'
  );
  const actionLoading = ref<string | null>(null);

  const myDocuments = computed(() => wiki.getMyDocuments());
  const recentRead = computed(() => wiki.getRecentRead(5));
  const myRequests = computed(() => wiki.myAccessRequests);
  const pendingApprovals = computed(() => wiki.pendingApprovals);

  watch(
    () => route.query.tab,
    (tab) => {
      if (tab === 'approvals') activeTab.value = 'approvals';
      else if (tab === 'requests') activeTab.value = 'requests';
    }
  );

  function openDoc(spaceId: string, pageId: string) {
    router.push({ name: 'page', params: { spaceId, pageId } });
  }

  function logout() {
    auth.logout();
    router.replace({ name: 'login' });
  }

  function statusLabel(status: AccessRequest['status']) {
    return { pending: '待审批', approved: '已通过', rejected: '已拒绝' }[status];
  }

  function statusClass(status: AccessRequest['status']) {
    return `profile-access__status--${status}`;
  }

  function approvalUrl(req: AccessRequest) {
    return appFullUrl(req.approvalPath);
  }

  async function copyText(text: string) {
    await navigator.clipboard.writeText(text);
  }

  async function handleApprove(requestId: string) {
    actionLoading.value = requestId;
    try {
      await wiki.approveAccessRequest(requestId);
    } finally {
      actionLoading.value = null;
    }
  }

  async function handleReject(requestId: string) {
    actionLoading.value = requestId;
    try {
      await wiki.rejectAccessRequest(requestId);
    } finally {
      actionLoading.value = null;
    }
  }

  function switchTab(tab: 'requests' | 'approvals') {
    activeTab.value = tab;
    router.replace({ name: 'profile', query: { tab } });
  }

  onMounted(async () => {
    await wiki.loadMyAccessRequests();
    await wiki.loadPendingApprovals();
    if (route.query.tab === 'approvals' || pendingApprovals.value.length) {
      activeTab.value = route.query.tab === 'requests' ? 'requests' : 'approvals';
    }
  });

  return {
    wiki,
    activeTab,
    actionLoading,
    myDocuments,
    recentRead,
    myRequests,
    pendingApprovals,
    excerpt: excerptContent,
    openDoc,
    logout,
    startNewDocument,
    statusLabel,
    statusClass,
    approvalUrl,
    copyText,
    handleApprove,
    handleReject,
    switchTab,
  };
}

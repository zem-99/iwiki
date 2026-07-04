import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, type AiProviderId, type AiSettingsStatus, type PlatformAdmin } from '@/services/api';
import { useWikiStore, type WikiSpace } from '@/stores/wiki';

export function useAdminSettings() {
  const router = useRouter();
  const wiki = useWikiStore();

  const loading = ref(true);
  const error = ref<string | null>(null);
  const admins = ref<PlatformAdmin[]>([]);
  const orgSpaces = ref<WikiSpace[]>([]);
  const aiSettings = ref<AiSettingsStatus | null>(null);
  const deepseekApiKey = ref('');
  const mimoApiKey = ref('');
  const aiSavingProvider = ref<AiProviderId | null>(null);
  const pageLookupId = ref('');
  const pageLookup = ref<{
    page: import('@/stores/wiki').WikiPage;
    space: import('@/stores/wiki').WikiSpace;
    childCount: number;
  } | null>(null);
  const pageLookupLoading = ref(false);
  const pageDeleteLoading = ref(false);
  const newAdminOAuthId = ref('');
  const adminSaving = ref(false);

  const spaceForm = ref({ name: '', description: '', visibility: 'public' as const });
  const editingSpaceId = ref<string | null>(null);
  const editSpaceForm = ref({
    name: '',
    description: '',
    visibility: 'public' as WikiSpace['visibility'],
  });

  async function refresh() {
    loading.value = true;
    error.value = null;
    try {
      const [adminRes, orgRes, aiRes] = await Promise.all([
        api.listPlatformAdmins(),
        api.getAdminOrg(),
        api.getAdminAiSettings(),
      ]);
      admins.value = adminRes.admins;
      orgSpaces.value = orgRes.spaces;
      aiSettings.value = aiRes;
      await wiki.bootstrap();
    } catch (e) {
      error.value = e instanceof Error ? e.message : '加载失败';
    } finally {
      loading.value = false;
    }
  }

  async function addAdmin() {
    const oauthId = newAdminOAuthId.value.trim();
    if (!oauthId) return;
    adminSaving.value = true;
    error.value = null;
    try {
      const { admins: list } = await api.addPlatformAdmin(oauthId);
      admins.value = list;
      newAdminOAuthId.value = '';
    } catch (e) {
      error.value = e instanceof Error ? e.message : '添加失败';
    } finally {
      adminSaving.value = false;
    }
  }

  async function removeAdmin(oauthId: string) {
    if (!confirm(`确定移除 OAuth ID ${oauthId} 的管理员权限？`)) return;
    adminSaving.value = true;
    error.value = null;
    try {
      const { admins: list } = await api.removePlatformAdmin(oauthId);
      admins.value = list;
    } catch (e) {
      error.value = e instanceof Error ? e.message : '移除失败';
    } finally {
      adminSaving.value = false;
    }
  }

  async function createSpace() {
    if (!spaceForm.value.name.trim()) return;
    error.value = null;
    try {
      await api.createAdminSpace({
        name: spaceForm.value.name,
        description: spaceForm.value.description,
        visibility: spaceForm.value.visibility,
      });
      spaceForm.value = { name: '', description: '', visibility: 'public' };
      await refresh();
    } catch (e) {
      error.value = e instanceof Error ? e.message : '创建空间失败';
    }
  }

  function startEditSpace(space: WikiSpace) {
    editingSpaceId.value = space.id;
    editSpaceForm.value = {
      name: space.name,
      description: space.description,
      visibility: space.visibility,
    };
  }

  async function saveSpace() {
    if (!editingSpaceId.value) return;
    error.value = null;
    try {
      await api.updateAdminSpace(editingSpaceId.value, editSpaceForm.value);
      editingSpaceId.value = null;
      await refresh();
    } catch (e) {
      error.value = e instanceof Error ? e.message : '保存空间失败';
    }
  }

  async function deleteSpace(spaceId: string) {
    if (!confirm('确定删除该空间？需先删除其下所有文档。')) return;
    error.value = null;
    try {
      await api.deleteAdminSpace(spaceId);
      await refresh();
    } catch (e) {
      error.value = e instanceof Error ? e.message : '删除空间失败';
    }
  }

  async function saveAiKey(provider: AiProviderId) {
    const key = (provider === 'deepseek' ? deepseekApiKey.value : mimoApiKey.value).trim();
    if (!key) return;
    aiSavingProvider.value = provider;
    error.value = null;
    try {
      aiSettings.value = await api.saveAdminAiSettings(key, provider);
      if (provider === 'deepseek') deepseekApiKey.value = '';
      else mimoApiKey.value = '';
    } catch (e) {
      error.value = e instanceof Error ? e.message : '保存 API Key 失败';
    } finally {
      aiSavingProvider.value = null;
    }
  }

  async function clearAiKey(provider: AiProviderId) {
    const label = provider === 'deepseek' ? 'DeepSeek' : 'MiMo';
    if (!confirm(`确定清除已保存的 ${label} API Key？`)) return;
    aiSavingProvider.value = provider;
    error.value = null;
    try {
      aiSettings.value = await api.clearAdminAiSettings(provider);
      if (provider === 'deepseek') deepseekApiKey.value = '';
      else mimoApiKey.value = '';
    } catch (e) {
      error.value = e instanceof Error ? e.message : '清除失败';
    } finally {
      aiSavingProvider.value = null;
    }
  }

  async function lookupPage() {
    const id = pageLookupId.value.trim();
    if (!id) return;
    pageLookupLoading.value = true;
    error.value = null;
    pageLookup.value = null;
    try {
      pageLookup.value = await api.getAdminPage(id);
    } catch (e) {
      error.value = e instanceof Error ? e.message : '查询失败';
    } finally {
      pageLookupLoading.value = false;
    }
  }

  async function deletePageById() {
    const id = pageLookupId.value.trim();
    if (!id || !pageLookup.value) return;
    const { page, childCount } = pageLookup.value;
    const hint =
      childCount > 0
        ? `将同时删除 ${childCount} 篇子文档。`
        : '';
    if (!confirm(`确定删除文档「${page.title}」（${id}）？${hint}`)) return;

    pageDeleteLoading.value = true;
    error.value = null;
    try {
      await api.deleteAdminPage(id);
      pageLookup.value = null;
      pageLookupId.value = '';
      await wiki.bootstrap();
    } catch (e) {
      error.value = e instanceof Error ? e.message : '删除失败';
    } finally {
      pageDeleteLoading.value = false;
    }
  }

  onMounted(async () => {
    if (!wiki.isPlatformAdmin) {
      router.replace({ name: 'spaces' });
      return;
    }
    await refresh();
  });

  return {
    wiki,
    loading,
    error,
    admins,
    orgSpaces,
    aiSettings,
    deepseekApiKey,
    mimoApiKey,
    aiSavingProvider,
    pageLookupId,
    pageLookup,
    pageLookupLoading,
    pageDeleteLoading,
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
    saveAiKey,
    clearAiKey,
    lookupPage,
    deletePageById,
  };
}

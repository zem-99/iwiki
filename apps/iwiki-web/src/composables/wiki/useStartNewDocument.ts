import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';

export function useStartNewDocument() {
  const route = useRoute();
  const router = useRouter();
  const wiki = useWikiStore();
  const starting = ref(false);

  function resolveSpaceId(): string | null {
    const fromRoute = route.params.spaceId as string | undefined;
    if (fromRoute) {
      const space = wiki.getSpace(fromRoute);
      if (space && wiki.canCreatePageInSpace(space)) return fromRoute;
    }
    const personal = wiki.getPersonalSpace();
    if (personal) return personal.id;
    return wiki.spaces.find((s) => wiki.canCreatePageInSpace(s))?.id ?? null;
  }

  async function startNewDocument(
    spaceId?: string,
    parentId: string | null = null,
    editorMode: 'rich' | 'markdown' = 'rich'
  ) {
    if (starting.value) return;
    const resolved = spaceId ?? resolveSpaceId();
    if (!resolved) return;

    starting.value = true;
    try {
      const space = wiki.getSpace(resolved);
      const visibility = space?.isPersonal ? 'private' : 'public';
      const pageId = await wiki.createPage(
        resolved,
        '未命名文档',
        parentId,
        visibility,
        [],
        '',
        [],
        editorMode
      );
      await router.push({
        name: 'page-edit',
        params: { spaceId: resolved, pageId },
        query: { new: '1', mode: editorMode },
      });
    } finally {
      starting.value = false;
    }
  }

  return { startNewDocument, starting };
}

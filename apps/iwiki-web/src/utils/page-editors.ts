export interface PageEditorProfile {
  id: string;
  name: string;
}

/** 文档阅读页编辑人摘要文案 */
export function formatPageEditorsSummary(
  editors: PageEditorProfile[],
  totalMemberCount?: number
): { label: string; expandable: boolean } {
  if (!editors.length) {
    return { label: '未知', expandable: false };
  }

  if (totalMemberCount && totalMemberCount > 1 && editors.length >= totalMemberCount) {
    return { label: '全体成员', expandable: true };
  }

  if (editors.length >= 6) {
    return { label: '全体成员', expandable: true };
  }

  if (editors.length <= 2) {
    return {
      label: editors.map((e) => e.name).join('、'),
      expandable: editors.length > 1,
    };
  }

  return {
    label: `${editors.slice(0, 2).map((e) => e.name).join('、')}…`,
    expandable: true,
  };
}

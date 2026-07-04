export interface TreeContextMenuItem {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
}

export interface TreeContextTarget {
  kind: 'root' | 'space' | 'page';
  spaceId?: string;
  pageId?: string;
  isPersonal?: boolean;
  label?: string;
}

import { ref } from 'vue';
import { useWikiStore } from '@/stores/wiki';

export function useCreateSpace() {
  const wiki = useWikiStore();
  const showModal = ref(false);
  const name = ref('');

  function openModal() {
    showModal.value = true;
  }

  function closeModal() {
    showModal.value = false;
  }

  async function submit() {
    if (!name.value.trim()) return;
    await wiki.createSpace(name.value.trim());
    closeModal();
    name.value = '';
  }

  return {
    wiki,
    showModal,
    name,
    openModal,
    closeModal,
    submit,
  };
}

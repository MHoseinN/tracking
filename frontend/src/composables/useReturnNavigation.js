import { useRouter } from 'vue-router';

export function useReturnNavigation() {
  const router = useRouter();
  return (fallback) => {
    const previous = window.history.state?.back;
    if (typeof previous === 'string' && previous.startsWith('/') && previous !== router.currentRoute.value.fullPath) {
      router.back();
    } else {
      router.push(fallback);
    }
  };
}

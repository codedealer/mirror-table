<script setup lang="ts">
import { useMounted } from '@vueuse/core';

// Route middleware can resolve Firebase before hydration. Match the server's loader first.
const mounted = useMounted();
const userStore = useUserStore();
const route = useRoute();
const { isAuthPending } = useAuthRouteBoundary(userStore, route);
</script>

<template>
  <AuthPending v-if="!mounted || isAuthPending" />
  <NuxtLayout v-else>
    <NuxtPage />
  </NuxtLayout>
</template>

<style lang="scss">
@use '@/assets/styles.scss';
</style>

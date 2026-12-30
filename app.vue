<script setup lang="ts">
import { useMounted } from '@vueuse/core';

// Route middleware can resolve Firebase before hydration. Match the server's loader first.
const mounted = useMounted();
const route = useRoute();
// The user store starts Google Identity Services even for signed-out visitors.
const isAuthPending = import.meta.env.DEV && route.path === '/dev'
  ? false
  : useAuthRouteBoundary(useUserStore(), route).isAuthPending;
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

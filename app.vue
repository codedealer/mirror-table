<script setup lang="ts">
const userStore = useUserStore();
const route = useRoute();
const { isAuthPending } = useAuthRouteBoundary(userStore, route);
</script>

<template>
  <AuthPending v-if="isAuthPending" />
  <NuxtLayout v-else>
    <NuxtPage />
  </NuxtLayout>
</template>

<style lang="scss">
@use '@/assets/styles.scss';
</style>

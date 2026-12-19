<script setup lang="ts">
import { navigateTo } from '#app';
import { signOut } from '~/composables/useFirebaseAuth';

const route = useRoute();
const showDevLab = computed(() => import.meta.dev && route.path === '/dashboard');
</script>

<template>
  <va-navbar class="mb-3">
    <template #left>
      <va-navbar-item>
        <NuxtLink to="/">
          <img src="/logo.svg" alt="Mirror Table" width="40" height="40">
        </NuxtLink>
      </va-navbar-item>
    </template>
    <template #right>
      <va-navbar-item v-if="showDevLab">
        <va-button
          aria-label="Prototype Lab"
          icon="science"
          preset="plain"
          color="primary"
          @click="navigateTo('/dev')"
        >
          <span class="lab-label">Prototype Lab</span>
        </va-button>
      </va-navbar-item>

      <va-navbar-item>
        <a
          href="https://github.com/codedealer/mirror-table"
          rel="nofollow"
          target="_blank"
        >
          <img src="/github.svg" width="24" height="24" alt="Github repository">
        </a>
      </va-navbar-item>

      <va-navbar-item>
        <va-divider class="va-divider--vertical" />
      </va-navbar-item>

      <va-navbar-item>
        <TheNavigationDrive />
      </va-navbar-item>
      <va-navbar-item>
        <va-button
          icon="logout"
          preset="primary"
          color="secondary-dark"
          @click="signOut"
        >
          Sign Out
        </va-button>
      </va-navbar-item>
    </template>
  </va-navbar>
</template>

<style lang="scss">
@media (max-width: 32rem) {
  .lab-label {
    display: none;
  }
  .va-navbar__right .va-navbar__item:not(:last-child) {
    margin-inline-end: 0.75rem;
  }
  .va-navbar__right .va-button {
    white-space: nowrap;
  }
}
.va-navbar__item {
  align-items: center;
  display: flex;
  .va-divider--vertical {
    display: block;
    height: 100%;
    border-right-color: var(--va-primary-dark);
  }
}
</style>

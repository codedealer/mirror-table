<script setup lang="ts">
useServerSeoMeta({
  title: 'Dashboard',
});
</script>

<template>
  <div class="dashboard-container">
    <h1 class="va-h1 mb">
      Tables List
    </h1>
    <div class="dashboard-content">
      <TablesList />
    </div>
  </div>
</template>

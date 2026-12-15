<template>
  <router-view :key="$route.path==='/learn/L3' ? $route.fullPath : $route.path" />
</template>

<template>
  <div class="bg-primary/15 border-b border-primary/20 px-6 py-2 text-xs text-primary-200 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center">
    <span>
      <strong class="font-semibold">Modo demo.</strong>
      Datos ficticios en un Postgres que corre en tu navegador. Todo vuelve a cero al recargar, y la IA está simulada con reglas.
    </span>
    <button class="font-semibold underline underline-offset-2 hover:text-white" @click="$emit('switch-user')">Cambiar de usuario</button>
  </div>
</template>

<script setup>
defineEmits(['switch-user'])
</script>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, useAttrs, useId, watch } from 'vue'
import PrimeDialog from 'primevue/dialog'
import { dockedDialogKey } from './docked-dialog'
defineOptions({inheritAttrs:false})
const props=withDefaults(defineProps<{visible?:boolean;management?:boolean;header?:string;closable?:boolean;pt?:Record<string,any>}>(),{closable:true})
const emit=defineEmits<{ 'update:visible':[value:boolean];show:[];hide:[];'after-hide':[] }>()
const host=inject(dockedDialogKey,null), id=useId(), attrs=useAttrs()
const active=computed(()=>host?.active.value===id)
function close(){emit('update:visible',false)}
function partClass(part:string){const value=props.pt?.[part];return typeof value==='object'?value?.class:undefined}
watch(()=>props.visible,(visible,previous)=>{if(!host||props.management)return;if(visible){host.open({id,close});emit('show')}else if(previous){host.remove(id);emit('hide');emit('after-hide')}},{immediate:true,flush:'post'})
onBeforeUnmount(()=>host?.remove(id))
</script>
<template>
  <Teleport v-if="host&&!management&&visible" to="#clu-docked-dialogs" defer>
    <section v-show="active" class="classic-docked-dialog" :class="[attrs.class,partClass('root')]" role="region" :aria-label="header||'CLU'">
      <div class="classic-docked-heading" :class="partClass('header')"><div class="classic-docked-heading-text"><slot name="header"><b>{{header}}</b></slot></div><button v-if="closable!==false" type="button" aria-label="Fermer / Close" @click="close">×</button></div>
      <div class="classic-docked-content" :class="partClass('content')"><slot/></div>
      <div v-if="$slots.footer" class="classic-docked-footer" :class="partClass('footer')"><slot name="footer"/></div>
    </section>
  </Teleport>
  <PrimeDialog v-else-if="!host||management" v-bind="attrs" :visible="visible" :header="header" :closable="closable!==false" :pt="pt" @update:visible="emit('update:visible',$event)" @show="emit('show')" @hide="emit('hide')" @after-hide="emit('after-hide')"><template v-for="(_,name) in $slots" #[name]="slotProps"><slot :name="name" v-bind="slotProps||{}"/></template></PrimeDialog>
</template>

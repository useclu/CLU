<script setup lang="ts">
import {computed} from 'vue'
import type {GeographicLine} from '../../../core/geographic/model.ts'
import {findModeByValue,modeToShape} from '../../../data/modes'
import Mode from '../../../components/editor/picto/Mode.vue'
import LineIndex from '../../../components/editor/picto/LineIndex.vue'
import CustomLineIndex from '../../../components/editor/picto/CustomLineIndex.vue'
const props=defineProps<{line:GeographicLine}>()
const mode=computed(()=>props.line.identity?.mode??findModeByValue(props.line.mode as Mode)?.value??null)
const shape=computed(()=>mode.value?modeToShape(mode.value):'ROUNDED_SQUARE')
</script>
<template><span class="geo-served-badge" :title="line.name"><Mode v-if="mode" :mode="mode"/><LineIndex v-if="line.identity" :index="line.identity" :mode="line.identity.mode"/><CustomLineIndex v-else :index="line.index||line.name" :shape="shape" :color="line.color"/></span></template>

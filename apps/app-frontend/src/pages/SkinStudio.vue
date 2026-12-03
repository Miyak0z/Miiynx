<script setup lang="ts">
/* Miiynx — Estúdio de skins: editor de pintura 64x64 + prévia 3D. */
import { Button, injectNotificationManager, SkinPreviewRenderer } from '@modrinth/ui'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'

import {
	Bitmap, blend, brushPoints, clearLayer, floodFill, fromLegacy, hexToRgba, History, layerMask,
	linePoints, MIIYNX_PALETTE, paint, rectPoints, rgbaToHex, SIZE, shade,
	type Layer, type Variant,
} from '@/features/skin-studio/engine'
import { add_and_equip_custom_skin } from '@/helpers/skins'

type Tool = 'pencil' | 'eraser' | 'bucket' | 'picker' | 'lighten' | 'darken' | 'rect'

const { handleError, addNotification } = injectNotificationManager()

const ZOOM = 8 // pixels de tela por pixel da skin
const canvasEl = ref<HTMLCanvasElement | null>(null)
const bitmap = shallowRef(new Bitmap())
const history = new History(100)
const variant = ref<Variant>('CLASSIC')
const layer = ref<Layer>('all')
const tool = ref<Tool>('pencil')
const color = ref('#ff4d7e')
const alpha = ref(255)
const brush = ref(1)
const showGrid = ref(true)
const previewSrc = ref('')
const tick = ref(0) // força redesenho/undo-redo na interface
const busy = ref(false)

const mask = computed(() => layerMask(variant.value, layer.value))
const canUndo = computed(() => (tick.value, history.canUndo()))
const canRedo = computed(() => (tick.value, history.canRedo()))

const TOOLS: [Tool, string, string][] = [
	['pencil', 'Lápis', 'P'],
	['eraser', 'Borracha', 'E'],
	['bucket', 'Balde', 'B'],
	['picker', 'Conta-gotas', 'I'],
	['lighten', 'Clarear', 'L'],
	['darken', 'Escurecer', 'D'],
	['rect', 'Retângulo', 'R'],
]

/* ---------- desenho ---------- */
function render() {
	const c = canvasEl.value
	if (!c) return
	const ctx = c.getContext('2d')!
	ctx.imageSmoothingEnabled = false
	// xadrez de fundo (transparência)
	for (let y = 0; y < SIZE; y++)
		for (let x = 0; x < SIZE; x++) {
			ctx.fillStyle = (x + y) % 2 ? '#2a2a32' : '#1f1f26'
			ctx.fillRect(x * ZOOM, y * ZOOM, ZOOM, ZOOM)
		}
	const img = new ImageData(new Uint8ClampedArray(bitmap.value.data), SIZE, SIZE)
	const off = document.createElement('canvas')
	off.width = off.height = SIZE
	off.getContext('2d')!.putImageData(img, 0, 0)
	ctx.drawImage(off, 0, 0, SIZE * ZOOM, SIZE * ZOOM)
	// escurece o que não é pintável na camada atual
	const m = mask.value
	ctx.fillStyle = 'rgba(0,0,0,0.55)'
	for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (!m[y * SIZE + x]) ctx.fillRect(x * ZOOM, y * ZOOM, ZOOM, ZOOM)
	if (showGrid.value) {
		ctx.strokeStyle = 'rgba(255,255,255,0.07)'
		ctx.lineWidth = 1
		ctx.beginPath()
		for (let i = 0; i <= SIZE; i++) {
			ctx.moveTo(i * ZOOM + 0.5, 0)
			ctx.lineTo(i * ZOOM + 0.5, SIZE * ZOOM)
			ctx.moveTo(0, i * ZOOM + 0.5)
			ctx.lineTo(SIZE * ZOOM, i * ZOOM + 0.5)
		}
		ctx.stroke()
	}
	// prévia 3D
	const out = document.createElement('canvas')
	out.width = out.height = SIZE
	out.getContext('2d')!.putImageData(img, 0, 0)
	previewSrc.value = out.toDataURL('image/png')
}

let raf = 0
function requestRender() {
	cancelAnimationFrame(raf)
	raf = requestAnimationFrame(render)
}

/* ---------- mouse ---------- */
let drawing = false
let last: [number, number] | null = null
let start: [number, number] | null = null
let snapshot: Bitmap | null = null

function pos(e: PointerEvent): [number, number] {
	const r = canvasEl.value!.getBoundingClientRect()
	return [Math.floor(((e.clientX - r.left) / r.width) * SIZE), Math.floor(((e.clientY - r.top) / r.height) * SIZE)]
}

function stroke(bm: Bitmap, pts: [number, number][]) {
	const m = mask.value
	const rgba = hexToRgba(color.value, alpha.value)
	if (tool.value === 'pencil') return rgba[3] === 255 ? paint(bm, pts, rgba, m) : blend(bm, pts, rgba, m)
	if (tool.value === 'eraser') return paint(bm, pts, [0, 0, 0, 0], m)
	if (tool.value === 'lighten') return shade(bm, pts, 0.12, m)
	if (tool.value === 'darken') return shade(bm, pts, -0.12, m)
	return 0
}

function onDown(e: PointerEvent) {
	if (e.button !== 0) return
	const [x, y] = pos(e)
	if (!Bitmap.inside(x, y)) return
	canvasEl.value!.setPointerCapture(e.pointerId)
	if (tool.value === 'picker') {
		const c = bitmap.value.get(x, y)
		if (c[3] > 0) {
			color.value = rgbaToHex(c)
			alpha.value = c[3]
		}
		return
	}
	history.push(bitmap.value)
	tick.value++
	const bm = bitmap.value.clone()
	if (tool.value === 'bucket') {
		floodFill(bm, x, y, tool.value === 'bucket' ? hexToRgba(color.value, alpha.value) : [0, 0, 0, 0], mask.value)
		bitmap.value = bm
		requestRender()
		return
	}
	drawing = true
	last = [x, y]
	start = [x, y]
	snapshot = bitmap.value.clone()
	if (tool.value !== 'rect') stroke(bm, brushPoints(x, y, brush.value))
	bitmap.value = bm
	requestRender()
}

function onMove(e: PointerEvent) {
	if (!drawing || !last) return
	const [x, y] = pos(e)
	if (tool.value === 'rect' && start && snapshot) {
		const bm = snapshot.clone()
		paint(bm, rectPoints(start[0], start[1], x, y, e.shiftKey), hexToRgba(color.value, alpha.value), mask.value)
		bitmap.value = bm
		requestRender()
		return
	}
	if (x === last[0] && y === last[1]) return
	const bm = bitmap.value.clone()
	for (const [px, py] of linePoints(last[0], last[1], x, y)) stroke(bm, brushPoints(px, py, brush.value))
	bitmap.value = bm
	last = [x, y]
	requestRender()
}

function onUp() {
	drawing = false
	last = start = snapshot = null
}

/* ---------- ações ---------- */
function undo() {
	const b = history.undo(bitmap.value)
	if (b) bitmap.value = b
	tick.value++
	requestRender()
}
function redo() {
	const b = history.redo(bitmap.value)
	if (b) bitmap.value = b
	tick.value++
	requestRender()
}
function clearCurrent() {
	history.push(bitmap.value)
	const bm = bitmap.value.clone()
	clearLayer(bm, variant.value, layer.value)
	bitmap.value = bm
	tick.value++
	requestRender()
}

function toPngBlob(): Promise<Blob> {
	const c = document.createElement('canvas')
	c.width = c.height = SIZE
	c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(bitmap.value.data), SIZE, SIZE), 0, 0)
	return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Falha ao gerar o PNG'))), 'image/png'))
}

async function exportPng() {
	const url = URL.createObjectURL(await toPngBlob())
	const a = document.createElement('a')
	a.href = url
	a.download = 'miiynx-skin.png'
	a.click()
	setTimeout(() => URL.revokeObjectURL(url), 2000)
}

async function importFile(e: Event) {
	const input = e.target as HTMLInputElement
	const file = input.files?.[0]
	input.value = ''
	if (!file) return
	try {
		const bmp = await createImageBitmap(file)
		if (bmp.width !== 64 || (bmp.height !== 64 && bmp.height !== 32)) {
			addNotification({ title: 'Imagem inválida', text: 'A skin precisa ter 64x64 (ou 64x32, formato antigo).', type: 'error' })
			return
		}
		const c = document.createElement('canvas')
		c.width = bmp.width
		c.height = bmp.height
		const ctx = c.getContext('2d')!
		ctx.drawImage(bmp, 0, 0)
		const d = ctx.getImageData(0, 0, bmp.width, bmp.height)
		history.push(bitmap.value)
		bitmap.value = bmp.height === 32 ? fromLegacy(d) : new Bitmap(d.data)
		tick.value++
		requestRender()
	} catch (err) {
		handleError(err as Error)
	}
}

async function equip() {
	busy.value = true
	try {
		const bytes = new Uint8Array(await (await toPngBlob()).arrayBuffer())
		await add_and_equip_custom_skin(bytes, variant.value)
		addNotification({ title: 'Skin aplicada', text: 'Ela já está equipada na sua conta (aba Skins).', type: 'success' })
	} catch (err) {
		handleError(err as Error)
	} finally {
		busy.value = false
	}
}

function onKey(e: KeyboardEvent) {
	const t = e.target as HTMLElement
	if (t && ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return
	if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
		e.preventDefault()
		e.shiftKey ? redo() : undo()
		return
	}
	if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
		e.preventDefault()
		redo()
		return
	}
	const hit = TOOLS.find(([, , k]) => k.toLowerCase() === e.key.toLowerCase())
	if (hit && !e.ctrlKey && !e.metaKey) tool.value = hit[0]
}

watch([variant, layer, showGrid], requestRender)
onMounted(() => {
	render()
	window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
	cancelAnimationFrame(raf)
	window.removeEventListener('keydown', onKey)
})
</script>

<template>
	<div class="studio">
		<aside class="panel">
			<h1>Estúdio de skins</h1>
			<p class="muted">Pinte sua skin e veja em 3D ao lado.</p>

			<h3>Ferramentas</h3>
			<div class="tools">
				<button
					v-for="[id, label, key] in TOOLS"
					:key="id"
					class="tool"
					:class="{ on: tool === id }"
					:title="`${label} (${key})`"
					@click="tool = id"
				>
					{{ label }}
				</button>
			</div>
			<label class="row">Pincel
				<input v-model.number="brush" type="range" min="1" max="4" :disabled="tool === 'bucket' || tool === 'picker' || tool === 'rect'" />
				<span>{{ brush }}px</span>
			</label>

			<h3>Cor</h3>
			<div class="row">
				<input v-model="color" type="color" class="swatch" aria-label="Cor" />
				<input v-model="color" class="hex" maxlength="7" spellcheck="false" />
			</div>
			<label class="row">Opacidade
				<input v-model.number="alpha" type="range" min="1" max="255" />
				<span>{{ Math.round((alpha / 255) * 100) }}%</span>
			</label>
			<div class="palette">
				<button
					v-for="c in MIIYNX_PALETTE"
					:key="c"
					class="chip"
					:style="{ background: c }"
					:title="c"
					@click="((color = c), (alpha = 255))"
				/>
			</div>

			<h3>Camada e modelo</h3>
			<label class="row">Camada
				<select v-model="layer">
					<option value="all">Todas</option>
					<option value="base">Só base</option>
					<option value="outer">Só externa (chapéu, jaqueta…)</option>
				</select>
			</label>
			<label class="row">Modelo
				<select v-model="variant">
					<option value="CLASSIC">Clássico (braço 4px)</option>
					<option value="SLIM">Magro (braço 3px)</option>
				</select>
			</label>
			<label class="row"><input v-model="showGrid" type="checkbox" /> Mostrar grade</label>
		</aside>

		<main class="stage">
			<div class="bar">
				<Button :disabled="!canUndo" @click="undo">Desfazer</Button>
				<Button :disabled="!canRedo" @click="redo">Refazer</Button>
				<Button @click="clearCurrent">Limpar camada</Button>
				<label class="file">
					Importar PNG
					<input type="file" accept="image/png" @change="importFile" />
				</label>
				<Button @click="exportPng">Exportar PNG</Button>
				<Button color="brand" :disabled="busy" @click="equip">{{ busy ? 'Aplicando…' : 'Aplicar na minha conta' }}</Button>
			</div>
			<canvas
				ref="canvasEl"
				class="canvas"
				:width="SIZE * ZOOM"
				:height="SIZE * ZOOM"
				@pointerdown="onDown"
				@pointermove="onMove"
				@pointerup="onUp"
				@pointercancel="onUp"
			/>
			<p class="muted">Atalhos: P lápis · E borracha · B balde · I conta-gotas · Ctrl+Z desfazer · Ctrl+Y refazer · no retângulo, Shift preenche.</p>
		</main>

		<section class="preview">
			<SkinPreviewRenderer :texture-src="previewSrc" :variant="variant" :initial-rotation="Math.PI / 8" />
		</section>
	</div>
</template>

<style scoped>
.studio {
	display: grid;
	grid-template-columns: 260px minmax(0, auto) minmax(260px, 1fr);
	gap: 1.25rem;
	padding: 1.25rem;
	align-items: start;
}
.panel, .stage { display: flex; flex-direction: column; gap: 0.6rem; }
h1 { margin: 0; font-size: 1.5rem; font-weight: 800; color: var(--color-brand); }
h3 { margin: 0.8rem 0 0; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--color-secondary); }
.muted { margin: 0; color: var(--color-secondary); font-size: 0.85rem; }
.tools { display: grid; grid-template-columns: 1fr 1fr; gap: 0.4rem; }
.tool { padding: 0.45rem; border-radius: var(--radius-md); border: 1px solid transparent; background: var(--color-button-bg); color: var(--color-base); cursor: pointer; }
.tool.on { background: var(--color-brand-highlight); border-color: var(--color-brand); color: var(--color-brand); font-weight: 700; }
.row { display: flex; align-items: center; gap: 0.5rem; }
.row input[type='range'] { flex: 1; accent-color: var(--color-brand); }
.row select, .hex { flex: 1; min-width: 0; }
.swatch { width: 2.4rem; height: 2.2rem; padding: 0; border: none; background: none; cursor: pointer; }
.palette { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; }
.chip { aspect-ratio: 1; border-radius: 4px; border: 1px solid rgba(255, 255, 255, 0.15); cursor: pointer; }
.bar { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
.file { position: relative; padding: 0.5rem 0.9rem; border-radius: var(--radius-md); background: var(--color-button-bg); cursor: pointer; }
.file input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.canvas { width: min(512px, 100%); aspect-ratio: 1; image-rendering: pixelated; border-radius: var(--radius-md); border: 2px solid var(--color-brand); cursor: crosshair; touch-action: none; }
.preview { position: sticky; top: 1.25rem; height: 78vh; display: flex; align-items: center; justify-content: center; }
@media (max-width: 1100px) { .studio { grid-template-columns: 1fr; } .preview { position: static; height: 50vh; } }
</style>

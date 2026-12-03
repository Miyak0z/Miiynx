/*
 * Miiynx — Estúdio de skins: motor de pintura (sem DOM, sem Vue; testável em Node).
 * Trabalha numa textura 64x64 RGBA, no formato padrão de skins do Minecraft.
 */

export type Variant = 'CLASSIC' | 'SLIM'
export type Layer = 'all' | 'base' | 'outer'
export type Rgba = [number, number, number, number]

export const SIZE = 64

export interface Region {
	id: string
	part: string // head | body | rightArm | leftArm | rightLeg | leftLeg
	partLabel: string
	layer: 'base' | 'outer'
	face: 'top' | 'bottom' | 'right' | 'front' | 'left' | 'back'
	faceLabel: string
	x: number
	y: number
	w: number
	h: number
}

interface BoxDef {
	part: string
	label: string
	outerLabel: string
	w: number
	h: number
	d: number
	base: [number, number]
	outer: [number, number]
	slimW?: number
}

// Caixas da skin: tamanho (largura, altura, profundidade) e onde começam na textura.
const BOXES: BoxDef[] = [
	{ part: 'head', label: 'Cabeça', outerLabel: 'Chapéu', w: 8, h: 8, d: 8, base: [0, 0], outer: [32, 0] },
	{ part: 'body', label: 'Corpo', outerLabel: 'Jaqueta', w: 8, h: 12, d: 4, base: [16, 16], outer: [16, 32] },
	{ part: 'rightArm', label: 'Braço direito', outerLabel: 'Manga direita', w: 4, h: 12, d: 4, slimW: 3, base: [40, 16], outer: [40, 32] },
	{ part: 'leftArm', label: 'Braço esquerdo', outerLabel: 'Manga esquerda', w: 4, h: 12, d: 4, slimW: 3, base: [32, 48], outer: [48, 48] },
	{ part: 'rightLeg', label: 'Perna direita', outerLabel: 'Calça direita', w: 4, h: 12, d: 4, base: [0, 16], outer: [0, 32] },
	{ part: 'leftLeg', label: 'Perna esquerda', outerLabel: 'Calça esquerda', w: 4, h: 12, d: 4, base: [16, 48], outer: [0, 48] },
]

const FACE_LABELS: Record<Region['face'], string> = {
	top: 'Topo',
	bottom: 'Base',
	right: 'Direita',
	front: 'Frente',
	left: 'Esquerda',
	back: 'Costas',
}

/** As 6 faces de uma caixa w×h×d que começa em (u, v) na textura. */
function boxFaces(u: number, v: number, w: number, h: number, d: number) {
	return [
		{ face: 'top' as const, x: u + d, y: v, w, h: d },
		{ face: 'bottom' as const, x: u + d + w, y: v, w, h: d },
		{ face: 'right' as const, x: u, y: v + d, w: d, h },
		{ face: 'front' as const, x: u + d, y: v + d, w, h },
		{ face: 'left' as const, x: u + d + w, y: v + d, w: d, h },
		{ face: 'back' as const, x: u + 2 * d + w, y: v + d, w, h },
	]
}

/** Todas as regiões pintáveis da skin (cada face de cada parte, nas duas camadas). */
export function buildRegions(variant: Variant): Region[] {
	const out: Region[] = []
	for (const b of BOXES) {
		const w = variant === 'SLIM' && b.slimW ? b.slimW : b.w
		for (const layer of ['base', 'outer'] as const) {
			const [u, v] = layer === 'base' ? b.base : b.outer
			for (const f of boxFaces(u, v, w, b.h, b.d)) {
				out.push({
					id: `${b.part}.${layer}.${f.face}`,
					part: b.part,
					partLabel: layer === 'base' ? b.label : b.outerLabel,
					layer,
					face: f.face,
					faceLabel: FACE_LABELS[f.face],
					x: f.x,
					y: f.y,
					w: f.w,
					h: f.h,
				})
			}
		}
	}
	return out
}

/** Máscara 64x64 (1 = pixel que pertence à skin / à camada escolhida). */
export function layerMask(variant: Variant, layer: Layer): Uint8Array {
	const mask = new Uint8Array(SIZE * SIZE)
	for (const r of buildRegions(variant)) {
		if (layer !== 'all' && r.layer !== layer) continue
		for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) mask[y * SIZE + x] = 1
	}
	return mask
}

export class Bitmap {
	data: Uint8ClampedArray
	constructor(data?: Uint8ClampedArray) {
		this.data = data ? new Uint8ClampedArray(data) : new Uint8ClampedArray(SIZE * SIZE * 4)
	}
	static inside(x: number, y: number) {
		return x >= 0 && y >= 0 && x < SIZE && y < SIZE
	}
	get(x: number, y: number): Rgba {
		const i = (y * SIZE + x) * 4
		return [this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]]
	}
	set(x: number, y: number, c: Rgba) {
		const i = (y * SIZE + x) * 4
		this.data[i] = c[0]
		this.data[i + 1] = c[1]
		this.data[i + 2] = c[2]
		this.data[i + 3] = c[3]
	}
	clone() {
		return new Bitmap(this.data)
	}
	equals(o: Bitmap) {
		return this.data.length === o.data.length && this.data.every((v, i) => v === o.data[i])
	}
}

export const same = (a: Rgba, b: Rgba) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]

export function hexToRgba(hex: string, alpha = 255): Rgba {
	const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
	if (!m) return [0, 0, 0, alpha]
	const n = parseInt(m[1], 16)
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha]
}

export function rgbaToHex(c: Rgba): string {
	return `#${[c[0], c[1], c[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

/** Pontos de uma linha entre dois pixels (Bresenham). */
export function linePoints(x0: number, y0: number, x1: number, y1: number): [number, number][] {
	const pts: [number, number][] = []
	let dx = Math.abs(x1 - x0)
	const sx = x0 < x1 ? 1 : -1
	let dy = -Math.abs(y1 - y0)
	const sy = y0 < y1 ? 1 : -1
	let err = dx + dy
	let x = x0
	let y = y0
	for (;;) {
		pts.push([x, y])
		if (x === x1 && y === y1) break
		const e2 = 2 * err
		if (e2 >= dy) {
			err += dy
			x += sx
		}
		if (e2 <= dx) {
			err += dx
			y += sy
		}
	}
	return pts
}

/** Pixels do pincel de tamanho 1..4 centrado em (cx, cy). */
export function brushPoints(cx: number, cy: number, size: number): [number, number][] {
	const s = Math.max(1, Math.min(4, Math.floor(size)))
	const start = -Math.floor((s - 1) / 2)
	const pts: [number, number][] = []
	for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) pts.push([cx + start + i, cy + start + j])
	return pts
}

export function rectPoints(x0: number, y0: number, x1: number, y1: number, filled: boolean): [number, number][] {
	const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)]
	const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)]
	const pts: [number, number][] = []
	for (let y = ay; y <= by; y++)
		for (let x = ax; x <= bx; x++) if (filled || x === ax || x === bx || y === ay || y === by) pts.push([x, y])
	return pts
}

/** Escreve (ou apaga) pixels, respeitando a máscara. Devolve quantos pixels mudaram. */
export function paint(bm: Bitmap, pts: [number, number][], color: Rgba, mask?: Uint8Array): number {
	let changed = 0
	for (const [x, y] of pts) {
		if (!Bitmap.inside(x, y) || (mask && !mask[y * SIZE + x])) continue
		if (!same(bm.get(x, y), color)) {
			bm.set(x, y, color)
			changed++
		}
	}
	return changed
}

/** Mistura a cor sobre o pixel (alfa normal), para o pincel com transparência. */
export function blend(bm: Bitmap, pts: [number, number][], color: Rgba, mask?: Uint8Array): number {
	let changed = 0
	for (const [x, y] of pts) {
		if (!Bitmap.inside(x, y) || (mask && !mask[y * SIZE + x])) continue
		const dst = bm.get(x, y)
		const a = color[3] / 255
		const da = dst[3] / 255
		const oa = a + da * (1 - a)
		const mix = (s: number, d: number) => (oa === 0 ? 0 : Math.round((s * a + d * da * (1 - a)) / oa))
		const out: Rgba = [mix(color[0], dst[0]), mix(color[1], dst[1]), mix(color[2], dst[2]), Math.round(oa * 255)]
		if (!same(out, dst)) {
			bm.set(x, y, out)
			changed++
		}
	}
	return changed
}

/** Balde de tinta: pinta a área contígua da mesma cor, só dentro da máscara. */
export function floodFill(bm: Bitmap, x: number, y: number, color: Rgba, mask?: Uint8Array): number {
	if (!Bitmap.inside(x, y) || (mask && !mask[y * SIZE + x])) return 0
	const target = bm.get(x, y)
	if (same(target, color)) return 0
	const stack: [number, number][] = [[x, y]]
	const seen = new Uint8Array(SIZE * SIZE)
	let changed = 0
	while (stack.length) {
		const [cx, cy] = stack.pop() as [number, number]
		if (!Bitmap.inside(cx, cy)) continue
		const k = cy * SIZE + cx
		if (seen[k] || (mask && !mask[k]) || !same(bm.get(cx, cy), target)) continue
		seen[k] = 1
		bm.set(cx, cy, color)
		changed++
		stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1])
	}
	return changed
}

/** Clareia (amount > 0) ou escurece (amount < 0) os pixels, de -1 a 1. */
export function shade(bm: Bitmap, pts: [number, number][], amount: number, mask?: Uint8Array): number {
	let changed = 0
	for (const [x, y] of pts) {
		if (!Bitmap.inside(x, y) || (mask && !mask[y * SIZE + x])) continue
		const c = bm.get(x, y)
		if (c[3] === 0) continue
		const f = (v: number) => Math.max(0, Math.min(255, Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount))))
		const out: Rgba = [f(c[0]), f(c[1]), f(c[2]), c[3]]
		if (!same(out, c)) {
			bm.set(x, y, out)
			changed++
		}
	}
	return changed
}

/** Limpa os pixels da camada escolhida (tudo transparente). */
export function clearLayer(bm: Bitmap, variant: Variant, layer: Layer) {
	const mask = layerMask(variant, layer)
	for (let i = 0; i < mask.length; i++) if (mask[i]) bm.data.fill(0, i * 4, i * 4 + 4)
}

/**
 * Converte uma skin antiga 64x32 em 64x64: copia perna e braço direitos (espelhados)
 * para o lado esquerdo, como o próprio Minecraft faz.
 */
export function fromLegacy(src: { width: number; height: number; data: Uint8ClampedArray }): Bitmap {
	const bm = new Bitmap()
	const w = Math.min(src.width, SIZE)
	const h = Math.min(src.height, SIZE)
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const i = (y * src.width + x) * 4
			bm.set(x, y, [src.data[i], src.data[i + 1], src.data[i + 2], src.data[i + 3]])
		}
	if (src.height === 32) {
		// [destino x, destino y, origem x, origem y, caixa (w,h,d)]
		const copy = (dx: number, dy: number, sx: number, sy: number, w2: number, h2: number, d2: number) => {
			const faces = [
				// topo/base: espelha só na horizontal e troca topo<->base não é preciso; o jogo espelha cada face
				[d2, 0, w2, d2, 'tb'],
				[d2 + w2, 0, w2, d2, 'tb'],
				[0, d2, d2, h2, 'side'],
				[d2, d2, w2, h2, 'front'],
				[d2 + w2, d2, d2, h2, 'side'],
				[2 * d2 + w2, d2, w2, h2, 'front'],
			] as const
			for (const [fx, fy, fw, fh, kind] of faces) {
				// esquerda <-> direita trocam de lugar quando espelhadas
				for (let y = 0; y < fh; y++)
					for (let x = 0; x < fw; x++) {
						let tx = fx + x
						let ox = fx + (fw - 1 - x)
						if (kind === 'side') {
							// lado direito vira lado esquerdo e vice-versa
							const isRight = fx === 0
							tx = (isRight ? d2 + w2 : 0) + x
							ox = fx + (fw - 1 - x)
						}
						bm.set(dx + tx, dy + fy + y, bm.get(sx + ox, sy + fy + y))
					}
			}
		}
		copy(16, 48, 0, 16, 4, 12, 4) // perna esquerda base <- perna direita
		copy(32, 48, 40, 16, 4, 12, 4) // braço esquerdo base <- braço direito
	}
	return bm
}

/** Histórico de desfazer/refazer com no máximo `limit` passos. */
export class History {
	private past: Uint8ClampedArray[] = []
	private future: Uint8ClampedArray[] = []
	private limit: number
	constructor(limit = 100) {
		this.limit = limit
	}
	/** Guarda o estado ANTES de uma alteração. */
	push(bm: Bitmap) {
		this.past.push(new Uint8ClampedArray(bm.data))
		if (this.past.length > this.limit) this.past.shift()
		this.future = []
	}
	canUndo() {
		return this.past.length > 0
	}
	canRedo() {
		return this.future.length > 0
	}
	undo(current: Bitmap): Bitmap | null {
		const prev = this.past.pop()
		if (!prev) return null
		this.future.push(new Uint8ClampedArray(current.data))
		return new Bitmap(prev)
	}
	redo(current: Bitmap): Bitmap | null {
		const next = this.future.pop()
		if (!next) return null
		this.past.push(new Uint8ClampedArray(current.data))
		return new Bitmap(next)
	}
}

/** Paleta inicial do Miiynx (sakura, preto e tons de pele/cabelo comuns). */
export const MIIYNX_PALETTE = [
	'#ff4d7e', '#e8335e', '#ff8fb0', '#ffd0dc', '#8a1030', '#2a0a14',
	'#000000', '#1f1f24', '#4a4a55', '#9a9aa8', '#d9d9e0', '#ffffff',
	'#f2c9a0', '#d9a066', '#a8714a', '#6b4328', '#3b2417', '#f5d742',
	'#58c06d', '#2f8f4e', '#4f9cff', '#2b5fb8', '#a56bff', '#ff9a3c',
]

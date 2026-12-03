<script setup>
// Miiynx: aviso de nova versão. Consulta a última release do GitHub e mostra um aviso com link de download.
// REPO e CURRENT são preenchidos pelo apply.mjs (--repo e --version).
import { onBeforeUnmount, onMounted, ref } from 'vue'

const REPO = 'Miyak0z/Miiynx'
const CURRENT = '1.0.2'

const latest = ref(null)
const url = ref('')
const dismissed = ref(false)
let timer

const parse = (v) =>
	String(v)
		.replace(/^v/i, '')
		.split('-')[0]
		.split('.')
		.map((n) => parseInt(n, 10) || 0)

function isNewer(a, b) {
	const x = parse(a)
	const y = parse(b)
	for (let i = 0; i < Math.max(x.length, y.length); i++) {
		const d = (x[i] || 0) - (y[i] || 0)
		if (d) return d > 0
	}
	return false
}

async function check() {
	try {
		const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
			headers: { Accept: 'application/vnd.github+json' },
		})
		if (!r.ok) return
		const j = await r.json()
		if (j.tag_name && isNewer(j.tag_name, CURRENT)) {
			latest.value = String(j.tag_name).replace(/^v/i, '')
			url.value = j.html_url
		}
	} catch {
		// sem internet ou bloqueado: sem aviso, sem erro
	}
}

onMounted(() => {
	setTimeout(check, 5000)
	timer = setInterval(check, 6 * 60 * 60 * 1000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
	<div v-if="latest && !dismissed" class="miiynx-update" role="status">
		<div class="miiynx-update__text">
			<strong>Miiynx {{ latest }} is available</strong>
			<span>You are on {{ CURRENT }}.</span>
		</div>
		<a :href="url" target="_blank" rel="noopener noreferrer" class="miiynx-update__btn">Download</a>
		<button type="button" class="miiynx-update__close" aria-label="Dismiss" @click="dismissed = true">
			×
		</button>
	</div>
</template>

<style scoped>
.miiynx-update {
	position: fixed;
	right: 1rem;
	bottom: 1rem;
	z-index: 300;
	display: flex;
	align-items: center;
	gap: 0.75rem;
	padding: 0.75rem 0.75rem 0.75rem 1rem;
	border-radius: 0.9rem;
	background: var(--color-raised-bg, #1a1218);
	border: 1px solid var(--brand-gradient-border, rgba(255, 143, 176, 0.25));
	box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);
	color: var(--color-contrast, #fff);
}
.miiynx-update__text {
	display: flex;
	flex-direction: column;
	gap: 0.1rem;
	font-size: 0.9rem;
}
.miiynx-update__text span {
	opacity: 0.7;
	font-size: 0.8rem;
}
.miiynx-update__btn {
	padding: 0.45rem 0.9rem;
	border-radius: 0.6rem;
	background: var(--color-brand, #ff4d7e);
	color: #1a0610;
	font-weight: 700;
	text-decoration: none;
}
.miiynx-update__close {
	background: transparent;
	border: 0;
	color: inherit;
	font-size: 1.3rem;
	line-height: 1;
	cursor: pointer;
	opacity: 0.6;
}
.miiynx-update__close:hover {
	opacity: 1;
}
</style>

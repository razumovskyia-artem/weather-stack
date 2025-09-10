<script setup>
import { ref, onMounted } from 'vue'
import { API_BASE } from './config'

const query = ref('')
const suggestions = ref([])
const showDropdown = ref(false)
const selected = ref(null)
const weather = ref(null)
const loadingSuggest = ref(false)
const loadingWeather = ref(false)
const error = ref('')

const sessions = ref([])
const loadingHistory = ref(false)

let t
function onInput() {
  error.value = ''
  selected.value = null
  weather.value = null
  showDropdown.value = false
  clearTimeout(t)
  if (query.value.trim().length < 2) { suggestions.value = []; return }
  t = setTimeout(fetchCities, 300)
}

async function fetchCities() {
  const q = query.value.trim()
  if (!q) return
  loadingSuggest.value = true
  suggestions.value = []
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&format=json`
    const res = await fetch(url)
    if (!res.ok) throw new Error()
    const data = await res.json()
    suggestions.value = (data.results || []).map(r => ({
      name: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
      lat: r.latitude, lon: r.longitude
    }))
    showDropdown.value = suggestions.value.length > 0
  } catch {
    error.value = 'Не удалось получить список городов'
  } finally {
    loadingSuggest.value = false
  }
}

function choose(item) {
  selected.value = item
  query.value = item.name
  showDropdown.value = false
}

async function fetchWeather() {
  error.value = ''
  weather.value = null

  if (!selected.value) {
    await fetchCities()
    if (!suggestions.value.length) { error.value = 'Город не найден'; return }
    selected.value = suggestions.value[0]
  }

  const { lat, lon, name } = selected.value
  loadingWeather.value = true
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`
    const res = await fetch(url)
    if (!res.ok) throw new Error()
    const data = await res.json()
    const cw = data.current_weather
    if (!cw) { error.value = 'Нет current_weather'; return }

    weather.value = { title: name, temp: cw.temperature, wind: cw.windspeed, dir: cw.winddirection, time: cw.time }

    // лог в БД через backend (Neon)
    await fetch(`${API_BASE}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query_text: query.value.trim(), result_json: weather.value })
    }).catch(() => {}) // не ломаем UI, если бэк недоступен

    await loadHistory()
  } catch {
    error.value = 'Не удалось получить погоду'
  } finally {
    loadingWeather.value = false
  }
}

async function loadHistory() {
  loadingHistory.value = true
  try {
    const res = await fetch(`${API_BASE}/api/sessions?limit=20`)
    if (!res.ok) throw new Error()
    sessions.value = await res.json()
  } catch {
    // молча
  } finally {
    loadingHistory.value = false
  }
}

onMounted(loadHistory)
</script>

<template>
  <div class="container">
    <h1 class="center">☀️ Погода</h1>

    <div class="card" style="margin-top:16px; position:relative;">
      <div class="row" style="margin-bottom:8px;">
        <input
          class="input"
          placeholder="Вкажи місто (Kyiv, Warsaw, Berlin)…"
          v-model="query"
          @input="onInput"
          @focus="query && query.length >= 2 && (showDropdown = suggestions.length > 0)"
          @keyup.enter="fetchWeather"
          autocomplete="off"
        />
        <button class="btn" @click="fetchWeather">
          {{ loadingWeather ? 'Завантаження…' : 'Показати погоду' }}
        </button>
      </div>
      <div class="hint">Введи ≥ 2 символи, обери місто зі списку або натисни Enter/кнопку.</div>

      <div
        v-if="showDropdown && suggestions.length"
        class="list"
        style="position:absolute; top:76px; left:0; right:0; z-index:10;"
      >
        <div
          v-for="(s, i) in suggestions"
          :key="i"
          class="item"
          @click="choose(s)"
        >
          {{ s.name }}
          <span class="badge mono" style="float:right;">{{ s.lat.toFixed(2) }}, {{ s.lon.toFixed(2) }}</span>
        </div>
      </div>

      <p v-if="error" style="color:#fca5a5; margin-top:10px;">⚠️ {{ error }}</p>
    </div>

    <div v-if="weather" class="card" style="margin-top:16px;">
      <h2 style="margin:0 0 8px 0;">{{ weather.title }}</h2>
      <div class="grid">
        <div><span class="badge">Температура</span><div style="margin-top:6px;">{{ weather.temp }} °C</div></div>
        <div><span class="badge">Вітер</span><div style="margin-top:6px;">{{ weather.wind }} м/с</div></div>
        <div><span class="badge">Напрямок</span><div style="margin-top:6px;">{{ weather.dir }}°</div></div>
        <div><span class="badge">Час</span><div style="margin-top:6px;">{{ weather.time }}</div></div>
      </div>
    </div>

    <!-- История -->
    <div class="card" style="margin-top:16px;">
      <h2 style="margin:0 0 8px 0;">История запросов</h2>
      <p v-if="loadingHistory" class="hint">Загрузка истории…</p>
      <div v-else>
        <div v-if="!sessions.length" class="hint">Пока пусто — сделай первый запрос.</div>
        <div v-else>
          <div v-for="s in sessions" :key="s.id" style="padding:10px 0; border-bottom:1px solid #223152;">
            <div class="mono" style="font-size:12px; opacity:.8">{{ new Date(s.created_at).toLocaleString() }}</div>
            <div><b>Запрос:</b> {{ s.query_text }}</div>
            <div class="hint"><b>Результат:</b> t={{ s.result_json?.temp }}°C; wind={{ s.result_json?.wind }} м/с</div>
          </div>
        </div>
      </div>
    </div>

    <p class="center" style="opacity:.7; margin-top:14px;">
      Дані: Open-Meteo Geocoding & Forecast; сесії зберігаються у PostgreSQL (Neon) через backend.
    </p>
  </div>
</template>



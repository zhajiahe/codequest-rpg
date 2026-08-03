<script setup>
defineProps({
  weather: { type: String, default: 'clear' },
  label: { type: String, default: '' },
})
</script>

<template>
  <div class="cq-weather" :data-weather="weather" aria-hidden="true">
    <div class="cq-weather-layer cq-weather-a" />
    <div class="cq-weather-layer cq-weather-b" />
    <div v-if="weather !== 'clear' && label" class="cq-weather-badge">{{ label }}</div>
  </div>
</template>

<style scoped>
.cq-weather {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 25;
  overflow: hidden;
}

.cq-weather-badge {
  position: absolute;
  top: 12px;
  right: 12px;
  padding: 4px 10px;
  font-family: 'Fredoka', sans-serif;
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #e8f0e9;
  background: rgba(18, 28, 22, 0.75);
  border: 2px solid #6fbf73;
  border-radius: 6px;
}

.cq-weather-layer {
  position: absolute;
  inset: -20%;
  opacity: 0;
}

/* Rain — diagonal streaks */
[data-weather='rain'] .cq-weather-a,
[data-weather='rain'] .cq-weather-b {
  opacity: 0.55;
  background-image: repeating-linear-gradient(
    -18deg,
    transparent,
    transparent 8px,
    rgba(180, 210, 255, 0.35) 8px,
    rgba(180, 210, 255, 0.35) 10px
  );
  animation: cq-rain 0.55s linear infinite;
}
[data-weather='rain'] .cq-weather-b {
  opacity: 0.35;
  animation-duration: 0.85s;
  animation-direction: reverse;
  filter: blur(0.5px);
}
[data-weather='rain'] {
  background: linear-gradient(180deg, rgba(40, 60, 90, 0.18), transparent 40%);
}

/* Snow — soft flakes via radial dots */
[data-weather='snow'] .cq-weather-a,
[data-weather='snow'] .cq-weather-b {
  opacity: 0.7;
  background-image: radial-gradient(circle, rgba(255, 255, 255, 0.95) 1.2px, transparent 1.5px),
    radial-gradient(circle, rgba(230, 245, 255, 0.7) 1px, transparent 1.4px);
  background-size: 48px 64px, 72px 90px;
  background-position: 0 0, 24px 32px;
  animation: cq-snow 6s linear infinite;
}
[data-weather='snow'] .cq-weather-b {
  opacity: 0.4;
  animation-duration: 9s;
  animation-direction: reverse;
}
[data-weather='snow'] {
  background: linear-gradient(180deg, rgba(200, 220, 240, 0.22), transparent 45%);
}

/* Wind — drifting haze bands */
[data-weather='wind'] .cq-weather-a,
[data-weather='wind'] .cq-weather-b {
  opacity: 0.35;
  background: repeating-linear-gradient(
    90deg,
    transparent,
    transparent 40px,
    rgba(255, 255, 255, 0.12) 40px,
    rgba(255, 255, 255, 0.12) 44px
  );
  animation: cq-wind 3.2s ease-in-out infinite;
}
[data-weather='wind'] .cq-weather-b {
  opacity: 0.2;
  animation-duration: 4.8s;
  animation-direction: reverse;
}

/* Fog — soft veil */
[data-weather='fog'] .cq-weather-a {
  opacity: 0.45;
  background: radial-gradient(ellipse at 30% 40%, rgba(210, 220, 230, 0.55), transparent 55%),
    radial-gradient(ellipse at 70% 60%, rgba(190, 200, 210, 0.4), transparent 50%);
  animation: cq-fog 8s ease-in-out infinite alternate;
}
[data-weather='fog'] .cq-weather-b {
  opacity: 0.25;
  background: linear-gradient(180deg, rgba(180, 190, 200, 0.25), transparent 60%);
}

@keyframes cq-rain {
  from {
    transform: translateY(-8%);
  }
  to {
    transform: translateY(8%);
  }
}

@keyframes cq-snow {
  from {
    transform: translateY(-10%) translateX(0);
  }
  to {
    transform: translateY(10%) translateX(4%);
  }
}

@keyframes cq-wind {
  0%,
  100% {
    transform: translateX(-4%);
  }
  50% {
    transform: translateX(4%);
  }
}

@keyframes cq-fog {
  from {
    transform: translateX(-3%) scale(1);
  }
  to {
    transform: translateX(3%) scale(1.05);
  }
}
</style>

<template>
  <!--
    Inline SVG clip-path definitions for organic AC-style shapes.
    Uses objectBoundingBox so paths scale to any element size (coords 0-1).
    Mount this once in App.vue — elements reference these via clip-path: url(#name).

    These work best on roughly square-ish or modestly rectangular elements.
    For full-width elements, fall back to asymmetric border-radius instead.
  -->
  <svg class="blob-defs" aria-hidden="true">
    <defs>
      <!--
        Panel blob — the primary AC shape. Organic wobbly rectangle
        like a dialogue box. Best on constrained-width elements (cards,
        login panels, modals, category tiles).
      -->
      <clipPath id="blob-panel" clipPathUnits="objectBoundingBox">
        <path d="
          M 0.07,0.008
          C 0.025,0.005 0.006,0.04 0.003,0.09
          L 0.00,0.45
          C -0.002,0.60 0.003,0.82 0.008,0.91
          C 0.013,0.965 0.04,0.995 0.085,0.998
          L 0.48,1.00
          C 0.62,1.003 0.80,0.997 0.91,0.993
          C 0.965,0.988 0.993,0.955 0.997,0.90
          L 1.00,0.50
          C 1.003,0.35 0.998,0.15 0.995,0.08
          C 0.99,0.03 0.965,0.003 0.92,0.001
          L 0.50,-0.003
          C 0.35,-0.004 0.16,0.002 0.07,0.008
          Z
        " />
      </clipPath>

      <!--
        Modal blob — slightly more exaggerated version for modals/dialogues.
        Used with breathing animation.
      -->
      <clipPath id="blob-modal" clipPathUnits="objectBoundingBox">
        <path d="
          M 0.08,0.012
          C 0.02,0.008 0.005,0.05 0.002,0.10
          L 0.00,0.50
          C -0.003,0.68 0.005,0.85 0.01,0.92
          C 0.018,0.975 0.05,0.998 0.10,1.00
          L 0.50,1.003
          C 0.68,1.005 0.85,0.998 0.92,0.99
          C 0.97,0.985 0.995,0.95 0.998,0.89
          L 1.00,0.48
          C 1.003,0.30 0.997,0.12 0.99,0.07
          C 0.985,0.025 0.955,0.002 0.90,0.00
          L 0.48,-0.005
          C 0.30,-0.006 0.14,0.005 0.08,0.012
          Z
        " />
      </clipPath>
    </defs>
  </svg>
</template>

<style scoped>
.blob-defs {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
}
</style>

import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Upload, Download, ImageIcon, Plus, X } from 'lucide-react'

// Aspora Icon Component
const AsporaIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 133 54" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M62.4339 53.7816H0C29.0717 37.0124 88.5329 4.54716 101.587 0H132.112C123.978 16.1966 120.414 37.8545 130.683 53.7768H83.4921C85.3776 43.5421 98.9177 18.025 115.589 3.85907H113.093C102.011 8.48322 76.1376 33.2448 62.4339 53.7768V53.7816Z"/>
  </svg>
)

// Types
interface ColorStop {
  id: string
  color: string
  position: number
}

interface CurvePoint {
  x: number
  y: number
}

interface Filter {
  id: string
  name: string
  gradient: ColorStop[]
}

// localStorage keys
const STORAGE_KEY = 'aspora-image-tool-settings'
const CUSTOM_FILTERS_KEY = 'aspora-custom-filters'

// Helper to generate unique ID
function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2)
}

// Fixed effect settings used by all filters
const FIXED_EFFECTS = {
  radialBlur: { amount: 8, centerX: 0.5, centerY: 0.5 },
  gaussianBlur: { radius: 1.5 },
  pinch: { amount: -8, centerX: 0.5, centerY: 0.5 },
  noise: { amount: 10, monochromatic: true },
  curves: { points: [{ x: 0, y: 0 }, { x: 0.25, y: 0.15 }, { x: 0.75, y: 0.85 }, { x: 1, y: 1 }] as CurvePoint[] },
}

// Filter presets - each filter uses the same effects but different gradients
const FILTERS: Filter[] = [
  {
    id: 'aspora',
    name: 'Aspora',
    gradient: [
      { id: '1', color: '#680d0d', position: 0 },
      { id: '2', color: '#e04f79', position: 50 },
      { id: '3', color: '#faa810', position: 100 },
    ]
  },
  {
    id: 'ocean',
    name: 'Ocean',
    gradient: [
      { id: '1', color: '#06484A', position: 0 },
      { id: '2', color: '#4E68F4', position: 50 },
      { id: '3', color: '#FAA810', position: 100 },
    ]
  },
  {
    id: 'sunset',
    name: 'Sunset',
    gradient: [
      { id: '1', color: '#510817', position: 0 },
      { id: '2', color: '#F76012', position: 50 },
      { id: '3', color: '#5058E2', position: 100 },
    ]
  },
  {
    id: 'desert',
    name: 'Desert',
    gradient: [
      { id: '1', color: '#514408', position: 0 },
      { id: '2', color: '#E2ED8F', position: 50 },
      { id: '3', color: '#56ACCC', position: 100 },
    ]
  },
  {
    id: 'forest',
    name: 'Forest',
    gradient: [
      { id: '1', color: '#354503', position: 0 },
      { id: '2', color: '#AFEA6A', position: 50 },
      { id: '3', color: '#44B6A6', position: 100 },
    ]
  },
  {
    id: 'coastal',
    name: 'Coastal',
    gradient: [
      { id: '1', color: '#08565D', position: 0 },
      { id: '2', color: '#48B1D8', position: 50 },
      { id: '3', color: '#F87A1B', position: 100 },
    ]
  },
]

// Helpers
function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return result
    ? { r: parseInt(result[1], 16), g: parseInt(result[2], 16), b: parseInt(result[3], 16) }
    : { r: 0, g: 0, b: 0 }
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}

function stopsToGradientCSS(stops: ColorStop[]): string {
  const sorted = [...stops].sort((a, b) => a.position - b.position)
  return 'linear-gradient(to right, ' + sorted.map(s => `${s.color} ${s.position}%`).join(', ') + ')'
}

// Effect functions
function buildCurvesLut(points: CurvePoint[]): number[] {
  const sorted = [...points].sort((a, b) => a.x - b.x)
  const lut: number[] = new Array(256)
  for (let i = 0; i < 256; i++) {
    const t = i / 255
    let left = sorted[0], right = sorted[sorted.length - 1]
    for (let j = 0; j < sorted.length - 1; j++) {
      if (t >= sorted[j].x && t <= sorted[j + 1].x) { left = sorted[j]; right = sorted[j + 1]; break }
    }
    if (t <= sorted[0].x) { lut[i] = Math.round(sorted[0].y * 255) }
    else if (t >= sorted[sorted.length - 1].x) { lut[i] = Math.round(sorted[sorted.length - 1].y * 255) }
    else {
      const range = right.x - left.x
      const localT = range > 0 ? (t - left.x) / range : 0
      const smoothT = localT * localT * (3 - 2 * localT)
      lut[i] = clamp(Math.round((left.y + (right.y - left.y) * smoothT) * 255), 0, 255)
    }
  }
  return lut
}

function buildGradientLut(stops: ColorStop[]): number[][] {
  const sorted = [...stops].sort((a, b) => a.position - b.position)
  const lut: number[][] = []
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * 100
    if (t <= sorted[0].position) { const c = hexToRgb(sorted[0].color); lut.push([c.r, c.g, c.b]); continue }
    if (t >= sorted[sorted.length - 1].position) { const c = hexToRgb(sorted[sorted.length - 1].color); lut.push([c.r, c.g, c.b]); continue }
    let left = sorted[0], right = sorted[sorted.length - 1]
    for (let j = 0; j < sorted.length - 1; j++) {
      if (t >= sorted[j].position && t <= sorted[j + 1].position) { left = sorted[j]; right = sorted[j + 1]; break }
    }
    const range = right.position - left.position
    const localT = range > 0 ? (t - left.position) / range : 0
    const c1 = hexToRgb(left.color), c2 = hexToRgb(right.color)
    lut.push([Math.round(c1.r + (c2.r - c1.r) * localT), Math.round(c1.g + (c2.g - c1.g) * localT), Math.round(c1.b + (c2.b - c1.b) * localT)])
  }
  return lut
}

function applyGaussianBlur(imageData: ImageData, strengthPercent: number): ImageData {
  if (strengthPercent <= 0) return imageData
  const width = imageData.width, height = imageData.height
  const src = new Uint8ClampedArray(imageData.data)
  const temp = new Uint8ClampedArray(src.length)
  const output = new Uint8ClampedArray(src.length)

  // Calculate radius as percentage of smaller dimension (resolution independent)
  const smallerDim = Math.min(width, height)
  const radius = Math.max(1, Math.round((strengthPercent / 100) * smallerDim))

  // Build 1D Gaussian kernel
  const sigma = radius / 2
  const kernelSize = radius * 2 + 1
  const kernel: number[] = []
  let kernelSum = 0

  for (let i = 0; i < kernelSize; i++) {
    const x = i - Math.floor(kernelSize / 2)
    const g = Math.exp(-(x * x) / (2 * sigma * sigma))
    kernel.push(g)
    kernelSum += g
  }

  // Normalize kernel
  for (let i = 0; i < kernelSize; i++) {
    kernel[i] /= kernelSum
  }

  const halfKernel = Math.floor(kernelSize / 2)

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let rSum = 0, gSum = 0, bSum = 0, aSum = 0

      for (let k = 0; k < kernelSize; k++) {
        const sx = clamp(x + k - halfKernel, 0, width - 1)
        const idx = (y * width + sx) * 4
        const weight = kernel[k]
        rSum += src[idx] * weight
        gSum += src[idx + 1] * weight
        bSum += src[idx + 2] * weight
        aSum += src[idx + 3] * weight
      }

      const outIdx = (y * width + x) * 4
      temp[outIdx] = rSum
      temp[outIdx + 1] = gSum
      temp[outIdx + 2] = bSum
      temp[outIdx + 3] = aSum
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let rSum = 0, gSum = 0, bSum = 0, aSum = 0

      for (let k = 0; k < kernelSize; k++) {
        const sy = clamp(y + k - halfKernel, 0, height - 1)
        const idx = (sy * width + x) * 4
        const weight = kernel[k]
        rSum += temp[idx] * weight
        gSum += temp[idx + 1] * weight
        bSum += temp[idx + 2] * weight
        aSum += temp[idx + 3] * weight
      }

      const outIdx = (y * width + x) * 4
      output[outIdx] = rSum
      output[outIdx + 1] = gSum
      output[outIdx + 2] = bSum
      output[outIdx + 3] = aSum
    }
  }

  return new ImageData(output, width, height)
}

function applyRadialBlur(imageData: ImageData, strengthPercent: number, centerX: number, centerY: number): ImageData {
  if (strengthPercent <= 0) return imageData
  const width = imageData.width, height = imageData.height
  const src = new Uint8ClampedArray(imageData.data)
  const output = new Uint8ClampedArray(src.length)
  const cx = centerX * width, cy = centerY * height

  // Quality samples - more = smoother but slower
  const samples = 24
  // Blur strength as percentage (consistent across all resolutions)
  const strength = strengthPercent / 100

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Vector from center to this pixel (normalized to 0-1 range)
      const dx = (x - cx) / width
      const dy = (y - cy) / height
      // Distance from center (normalized)
      const dist = Math.sqrt(dx * dx + dy * dy)

      // Blur amount increases with distance from center (like Photoshop zoom blur)
      const pixelStrength = strength * dist

      let rSum = 0, gSum = 0, bSum = 0, aSum = 0
      let validSamples = 0

      for (let i = 0; i < samples; i++) {
        // Sample both inward (-) and outward (+) along the radial line
        const t = ((i / (samples - 1)) - 0.5) * 2 * pixelStrength

        // Sample position: move along the radial direction (convert back to pixels)
        const sx = x - dx * width * t
        const sy = y - dy * height * t

        const sxi = Math.floor(sx)
        const syi = Math.floor(sy)

        if (sxi >= 0 && sxi < width && syi >= 0 && syi < height) {
          const idx = (syi * width + sxi) * 4
          rSum += src[idx]
          gSum += src[idx + 1]
          bSum += src[idx + 2]
          aSum += src[idx + 3]
          validSamples++
        }
      }

      const outIdx = (y * width + x) * 4
      if (validSamples > 0) {
        output[outIdx] = rSum / validSamples
        output[outIdx + 1] = gSum / validSamples
        output[outIdx + 2] = bSum / validSamples
        output[outIdx + 3] = aSum / validSamples
      } else {
        output[outIdx] = src[outIdx]
        output[outIdx + 1] = src[outIdx + 1]
        output[outIdx + 2] = src[outIdx + 2]
        output[outIdx + 3] = src[outIdx + 3]
      }
    }
  }
  return new ImageData(output, width, height)
}

function applyPinch(imageData: ImageData, amount: number, centerX: number, centerY: number): ImageData {
  const width = imageData.width, height = imageData.height, src = imageData.data
  const output = new Uint8ClampedArray(src.length)
  const cx = centerX * width, cy = centerY * height
  const maxRadius = Math.sqrt(width * width + height * height) / 2, strength = amount / 100
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx, dy = y - cy
      const dist = Math.sqrt(dx * dx + dy * dy), normalizedDist = dist / maxRadius
      const factor = strength > 0 ? Math.pow(normalizedDist, 1 + strength) : Math.pow(normalizedDist, 1 / (1 - strength))
      const newDist = factor * maxRadius, angle = Math.atan2(dy, dx)
      const sx = cx + Math.cos(angle) * newDist, sy = cy + Math.sin(angle) * newDist
      const outIdx = (y * width + x) * 4
      if (sx >= 0 && sx < width - 1 && sy >= 0 && sy < height - 1) {
        const x0 = Math.floor(sx), y0 = Math.floor(sy), xf = sx - x0, yf = sy - y0
        for (let c = 0; c < 4; c++) {
          const p00 = src[(y0 * width + x0) * 4 + c], p10 = src[(y0 * width + x0 + 1) * 4 + c]
          const p01 = src[((y0 + 1) * width + x0) * 4 + c], p11 = src[((y0 + 1) * width + x0 + 1) * 4 + c]
          output[outIdx + c] = p00 * (1 - xf) * (1 - yf) + p10 * xf * (1 - yf) + p01 * (1 - xf) * yf + p11 * xf * yf
        }
      } else { output[outIdx] = 0; output[outIdx + 1] = 0; output[outIdx + 2] = 0; output[outIdx + 3] = 255 }
    }
  }
  return new ImageData(output, width, height)
}

function scaleAndCropToFill(imageData: ImageData, cropPercent: number): ImageData {
  const width = imageData.width, height = imageData.height, src = imageData.data
  const output = new Uint8ClampedArray(width * height * 4)

  // Calculate the crop region (inner area without empty edges)
  const cropX = width * cropPercent
  const cropY = height * cropPercent
  const innerWidth = width - 2 * cropX
  const innerHeight = height - 2 * cropY

  // Scale factor to fill original dimensions
  const scaleX = width / innerWidth
  const scaleY = height / innerHeight

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Map output pixel to source position (scale down to inner region)
      const srcX = cropX + (x / scaleX)
      const srcY = cropY + (y / scaleY)

      // Bilinear interpolation
      const x0 = Math.floor(srcX), y0 = Math.floor(srcY)
      const x1 = Math.min(x0 + 1, width - 1), y1 = Math.min(y0 + 1, height - 1)
      const xf = srcX - x0, yf = srcY - y0

      const outIdx = (y * width + x) * 4

      for (let c = 0; c < 4; c++) {
        const p00 = src[(y0 * width + x0) * 4 + c]
        const p10 = src[(y0 * width + x1) * 4 + c]
        const p01 = src[(y1 * width + x0) * 4 + c]
        const p11 = src[(y1 * width + x1) * 4 + c]
        output[outIdx + c] = p00 * (1 - xf) * (1 - yf) + p10 * xf * (1 - yf) + p01 * (1 - xf) * yf + p11 * xf * yf
      }
    }
  }
  return new ImageData(output, width, height)
}

// Seeded random number generator for consistent noise
function seededRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898 + seed * 78.233) * 43758.5453
  return x - Math.floor(x)
}

function applyNoise(imageData: ImageData, amount: number, monochromatic: boolean): ImageData {
  const data = new Uint8ClampedArray(imageData.data)
  const width = imageData.width, height = imageData.height

  // Scale noise intensity based on resolution (reference: 600px)
  // Using square root for perceptually consistent noise across resolutions
  const referenceSize = 600
  const currentSize = Math.min(width, height)
  const resolutionScale = Math.max(1, Math.sqrt(currentSize / referenceSize))
  const strength = (amount / 100) * 255 * resolutionScale

  for (let i = 0; i < data.length; i += 4) {
    const pixelIndex = i / 4
    if (monochromatic) {
      const noise = (seededRandom(pixelIndex) - 0.5) * strength
      data[i] = clamp(data[i] + noise, 0, 255); data[i + 1] = clamp(data[i + 1] + noise, 0, 255); data[i + 2] = clamp(data[i + 2] + noise, 0, 255)
    } else {
      data[i] = clamp(data[i] + (seededRandom(pixelIndex) - 0.5) * strength, 0, 255)
      data[i + 1] = clamp(data[i + 1] + (seededRandom(pixelIndex + 1) - 0.5) * strength, 0, 255)
      data[i + 2] = clamp(data[i + 2] + (seededRandom(pixelIndex + 2) - 0.5) * strength, 0, 255)
    }
  }
  return new ImageData(data, imageData.width, imageData.height)
}

function applyCurves(imageData: ImageData, points: CurvePoint[]): ImageData {
  const lut = buildCurvesLut(points), data = new Uint8ClampedArray(imageData.data)
  for (let i = 0; i < data.length; i += 4) { data[i] = lut[data[i]]; data[i + 1] = lut[data[i + 1]]; data[i + 2] = lut[data[i + 2]] }
  return new ImageData(data, imageData.width, imageData.height)
}

function applyGradientMap(imageData: ImageData, stops: ColorStop[]): ImageData {
  const lut = buildGradientLut(stops), data = new Uint8ClampedArray(imageData.data)
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
    const rgb = lut[lum]; data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]
  }
  return new ImageData(data, imageData.width, imageData.height)
}

const PREVIEW_MAX_SIZE = 600

// Settings interface for persistence
interface ImageSettings {
  imageDataUrl: string | null
  imageName: string
  selectedFilterId: string
  gradientPositions: [number, number, number]
  radialBlurLevel: 'low' | 'medium' | 'high'
  gaussianBlurLevel: 'low' | 'medium' | 'high'
  perspectiveLevel: 'low' | 'medium' | 'high'
  noiseLevel: 'low' | 'medium' | 'high'
  contrastValue: number
}

const defaultSettings: ImageSettings = {
  imageDataUrl: null,
  imageName: '',
  selectedFilterId: 'aspora',
  gradientPositions: [0, 50, 100],
  radialBlurLevel: 'medium',
  gaussianBlurLevel: 'medium',
  perspectiveLevel: 'medium',
  noiseLevel: 'medium',
  contrastValue: 50,
}

// Main App
export default function App() {
  // Load settings from localStorage
  const [settings, setSettings] = useState<ImageSettings>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) {
        const data = JSON.parse(stored) as ImageSettings
        return { ...defaultSettings, ...data }
      }
    } catch (e) {
      console.error('Failed to load settings from localStorage:', e)
    }
    return defaultSettings
  })

  // Custom filters state - load from localStorage
  const [customFilters, setCustomFilters] = useState<Filter[]>(() => {
    try {
      const stored = localStorage.getItem(CUSTOM_FILTERS_KEY)
      if (stored) {
        const filters = JSON.parse(stored) as Filter[]
        if (Array.isArray(filters)) return filters
      }
    } catch (e) {
      console.error('Failed to load custom filters:', e)
    }
    return []
  })

  // Custom filter modal state
  const [showFilterModal, setShowFilterModal] = useState(false)
  const [newFilterName, setNewFilterName] = useState('')
  const [newFilterColors, setNewFilterColors] = useState<[string, string, string]>(['#000000', '#888888', '#ffffff'])

  // Combine preset and custom filters
  const allFilters = useMemo(() => [...FILTERS, ...customFilters], [customFilters])

  // Runtime state (not persisted - regenerated from image data)
  const [originalImage, setOriginalImage] = useState<HTMLImageElement | null>(null)
  const [originalImageData, setOriginalImageData] = useState<ImageData | null>(null)
  const [previewImageData, setPreviewImageData] = useState<ImageData | null>(null)
  const [processedUrl, setProcessedUrl] = useState<string | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [isDragging, setIsDragging] = useState(false)

  // Destructure settings for easy access
  const { selectedFilterId, gradientPositions, radialBlurLevel, gaussianBlurLevel, perspectiveLevel, noiseLevel, contrastValue } = settings

  // Update settings helper
  const updateSettings = useCallback((updates: Partial<ImageSettings>) => {
    setSettings(prev => ({ ...prev, ...updates }))
  }, [])

  // Setters
  const setSelectedFilterId = (id: string) => updateSettings({ selectedFilterId: id })
  const setGradientPositions = (positions: [number, number, number] | ((prev: [number, number, number]) => [number, number, number])) => {
    if (typeof positions === 'function') {
      updateSettings({ gradientPositions: positions(settings.gradientPositions) })
    } else {
      updateSettings({ gradientPositions: positions })
    }
  }
  const setRadialBlurLevel = (level: 'low' | 'medium' | 'high') => updateSettings({ radialBlurLevel: level })
  const setGaussianBlurLevel = (level: 'low' | 'medium' | 'high') => updateSettings({ gaussianBlurLevel: level })
  const setPerspectiveLevel = (level: 'low' | 'medium' | 'high') => updateSettings({ perspectiveLevel: level })
  const setNoiseLevel = (level: 'low' | 'medium' | 'high') => updateSettings({ noiseLevel: level })
  const setContrastValue = (value: number) => updateSettings({ contrastValue: value })

  // Percentage-based effect values
  const radialBlurPercents = { low: 3, medium: 6, high: 9 }
  const gaussianBlurPercents = { low: 0.15, medium: 0.3, high: 0.5 }
  const perspectiveValues = { low: -5, medium: -10, high: -20 }
  const noisePercents = { low: 5, medium: 10, high: 18 }
  const radialBlurPercent = radialBlurPercents[radialBlurLevel]
  const gaussianBlurPercent = gaussianBlurPercents[gaussianBlurLevel]
  const perspectiveAmount = perspectiveValues[perspectiveLevel]
  const noisePercent = noisePercents[noiseLevel]

  // Generate S-curve points based on contrast slider (0-100)
  // At 0: flat line (no contrast), at 50: moderate, at 100: extreme
  const contrastPoints = useMemo(() => {
    const contrastStrength = contrastValue / 100 * 0.25 // Max deviation of 0.25 from linear
    return [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.25 - contrastStrength },
      { x: 0.75, y: 0.75 + contrastStrength },
      { x: 1, y: 1 }
    ]
  }, [contrastValue])

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const frameRef = useRef<number>(0)
  const prevFilterIdRef = useRef<string>(selectedFilterId)

  const selectedFilter = allFilters.find(f => f.id === selectedFilterId) || FILTERS[0]

  // Save settings to localStorage (debounced)
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isFirstRender = useRef(true)
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)
    saveTimeoutRef.current = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
      } catch (e) {
        console.error('Failed to save settings to localStorage:', e)
      }
    }, 500)
  }, [settings])

  // Save custom filters to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_FILTERS_KEY, JSON.stringify(customFilters))
    } catch (e) {
      console.error('Failed to save custom filters:', e)
    }
  }, [customFilters])

  // Create a new custom filter
  const createCustomFilter = () => {
    if (!newFilterName.trim()) return
    const newFilter: Filter = {
      id: `custom-${generateId()}`,
      name: newFilterName.trim(),
      gradient: [
        { id: '1', color: newFilterColors[0], position: 0 },
        { id: '2', color: newFilterColors[1], position: 50 },
        { id: '3', color: newFilterColors[2], position: 100 },
      ]
    }
    setCustomFilters(prev => [...prev, newFilter])
    setShowFilterModal(false)
    setNewFilterName('')
    setNewFilterColors(['#000000', '#888888', '#ffffff'])
  }

  // Delete a custom filter
  const deleteCustomFilter = (filterId: string) => {
    setCustomFilters(prev => prev.filter(f => f.id !== filterId))
  }

  // Load image data from settings on mount
  useEffect(() => {
    if (!settings.imageDataUrl) {
      setOriginalImage(null)
      setOriginalImageData(null)
      setPreviewImageData(null)
      setProcessedUrl(null)
      return
    }

    // Load image from data URL
    const img = new Image()
    img.onload = () => {
      setOriginalImage(img)

      // Full resolution for export
      const fullCanvas = document.createElement('canvas')
      fullCanvas.width = img.width
      fullCanvas.height = img.height
      const fullCtx = fullCanvas.getContext('2d')
      if (fullCtx) {
        fullCtx.drawImage(img, 0, 0)
        setOriginalImageData(fullCtx.getImageData(0, 0, img.width, img.height))
      }

      // Scaled preview for real-time editing
      const scale = Math.min(PREVIEW_MAX_SIZE / img.width, PREVIEW_MAX_SIZE / img.height, 1)
      const previewWidth = Math.round(img.width * scale)
      const previewHeight = Math.round(img.height * scale)

      const previewCanvas = document.createElement('canvas')
      previewCanvas.width = previewWidth
      previewCanvas.height = previewHeight
      const previewCtx = previewCanvas.getContext('2d')
      if (previewCtx) {
        previewCtx.drawImage(img, 0, 0, previewWidth, previewHeight)
        setPreviewImageData(previewCtx.getImageData(0, 0, previewWidth, previewHeight))
      }
    }
    img.src = settings.imageDataUrl
  }, [settings.imageDataUrl])

  // Reset gradient positions when filter changes
  useEffect(() => {
    if (prevFilterIdRef.current !== selectedFilterId) {
      const filter = allFilters.find(f => f.id === selectedFilterId)
      if (filter) {
        const positions = filter.gradient
          .sort((a, b) => a.position - b.position)
          .map(s => s.position) as [number, number, number]
        updateSettings({ gradientPositions: positions })
      }
      prevFilterIdRef.current = selectedFilterId
    }
  }, [selectedFilterId, allFilters, updateSettings])

  // Handle paste from clipboard (Cmd+V / Ctrl+V)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return

      for (const item of items) {
        if (item.type.startsWith('image/')) {
          e.preventDefault()
          const file = item.getAsFile()
          if (file) {
            handleFile(file)
          }
          break
        }
      }
    }

    document.addEventListener('paste', handlePaste)
    return () => document.removeEventListener('paste', handlePaste)
  }, [])

  // Create gradient with custom positions
  const customGradient: ColorStop[] = selectedFilter.gradient
    .sort((a, b) => a.position - b.position)
    .map((stop, index) => ({
      ...stop,
      position: gradientPositions[index]
    }))

  // Process image with effects + selected filter's gradient
  const processWithFilter = useCallback((imageData: ImageData, _filter: Filter): ImageData => {
    let result = new ImageData(new Uint8ClampedArray(imageData.data), imageData.width, imageData.height)

    // Apply effects in order (all use percentages for resolution-independent results)
    if (radialBlurPercent > 0)
      result = applyRadialBlur(result, radialBlurPercent, FIXED_EFFECTS.radialBlur.centerX, FIXED_EFFECTS.radialBlur.centerY)
    if (gaussianBlurPercent > 0)
      result = applyGaussianBlur(result, gaussianBlurPercent)
    if (perspectiveAmount !== 0) {
      result = applyPinch(result, perspectiveAmount, FIXED_EFFECTS.pinch.centerX, FIXED_EFFECTS.pinch.centerY)
      // Scale and crop to fill original dimensions (removes empty edges from barrel distortion)
      if (perspectiveAmount < 0) {
        const cropPercent = Math.abs(perspectiveAmount) / 100 * 0.4
        result = scaleAndCropToFill(result, cropPercent)
      }
    }
    if (contrastPoints.length >= 2)
      result = applyCurves(result, contrastPoints)

    // Apply filter's unique gradient with custom positions
    if (customGradient.length >= 2)
      result = applyGradientMap(result, customGradient)

    // Noise applied last as film grain overlay
    if (noisePercent > 0)
      result = applyNoise(result, noisePercent, FIXED_EFFECTS.noise.monochromatic)

    return result
  }, [radialBlurPercent, gaussianBlurPercent, perspectiveAmount, noisePercent, contrastPoints, customGradient])

  // Real-time preview (uses scaled-down previewImageData for performance)
  const updatePreview = useCallback(() => {
    if (!previewImageData) return

    cancelAnimationFrame(frameRef.current)
    frameRef.current = requestAnimationFrame(() => {
      // Same processWithFilter() used for both preview and export
      const result = processWithFilter(previewImageData, selectedFilter)
      const canvas = canvasRef.current
      if (canvas) {
        canvas.width = result.width
        canvas.height = result.height
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.putImageData(result, 0, 0)
          setProcessedUrl(canvas.toDataURL('image/png'))
        }
      }
    })
  }, [previewImageData, selectedFilter, processWithFilter])

  useEffect(() => {
    if (previewImageData) updatePreview()
    return () => cancelAnimationFrame(frameRef.current)
  }, [selectedFilterId, previewImageData, updatePreview, radialBlurLevel, gaussianBlurLevel, perspectiveLevel, noiseLevel, contrastValue, gradientPositions])

  function handleFile(file: File) {
    const img = new Image()
    img.onload = () => {
      setOriginalImage(img)

      // Full resolution for export
      const fullCanvas = document.createElement('canvas')
      fullCanvas.width = img.width
      fullCanvas.height = img.height
      const fullCtx = fullCanvas.getContext('2d')
      if (!fullCtx) return

      fullCtx.drawImage(img, 0, 0)
      setOriginalImageData(fullCtx.getImageData(0, 0, img.width, img.height))

      // Create data URL for persistence
      const imageDataUrl = fullCanvas.toDataURL('image/jpeg', 0.9)

      // Scaled preview for real-time editing
      const scale = Math.min(PREVIEW_MAX_SIZE / img.width, PREVIEW_MAX_SIZE / img.height, 1)
      const previewWidth = Math.round(img.width * scale)
      const previewHeight = Math.round(img.height * scale)

      const previewCanvas = document.createElement('canvas')
      previewCanvas.width = previewWidth
      previewCanvas.height = previewHeight
      const previewCtx = previewCanvas.getContext('2d')
      if (previewCtx) {
        previewCtx.drawImage(img, 0, 0, previewWidth, previewHeight)
        setPreviewImageData(previewCtx.getImageData(0, 0, previewWidth, previewHeight))
      }

      // Save to settings
      updateSettings({
        imageDataUrl,
        imageName: file.name.replace(/\.[^/.]+$/, '') || 'Image',
      })

      // Clean up object URL
      URL.revokeObjectURL(img.src)
    }
    img.src = URL.createObjectURL(file)
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault(); setIsDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file && file.type.startsWith('image/')) handleFile(file)
  }

  async function downloadImage() {
    if (!originalImageData) return
    setIsExporting(true)

    // Process at full resolution using the same processWithFilter()
    await new Promise(resolve => setTimeout(resolve, 10))
    const result = processWithFilter(originalImageData, selectedFilter)

    const exportCanvas = document.createElement('canvas')
    exportCanvas.width = result.width
    exportCanvas.height = result.height
    const ctx = exportCanvas.getContext('2d')
    if (ctx) {
      ctx.putImageData(result, 0, 0)
      const a = document.createElement('a')
      // JPEG at 92% quality - good balance of quality and file size
      a.href = exportCanvas.toDataURL('image/jpeg', 0.92)
      a.download = `${settings.imageName || 'image'}-${selectedFilterId}.jpg`
      a.click()
    }
    setIsExporting(false)
  }

  return (
    <div className="min-h-screen bg-background relative grain">
      {/* Header */}
      <header className="border-b border-border/50 bg-background/80 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-[1400px] mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="relative">
              <div className="w-10 h-10 bg-foreground rounded-xl flex items-center justify-center hover-lift cursor-pointer p-2">
                <AsporaIcon className="w-full h-full text-background" />
              </div>
            </div>
            <div>
              <h1 className="text-lg font-semibold">Aspora Design</h1>
              <p className="text-[11px] text-muted-foreground">Graphic Device Generator</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="hover-lift border-border/50 hover:border-foreground/20"
            >
              <Upload className="h-4 w-4 mr-2" /> Upload
            </Button>
            {processedUrl && (
              <Button
                size="sm"
                onClick={downloadImage}
                disabled={isExporting}
                className="hover-lift bg-foreground hover:bg-foreground/90"
              >
                <Download className="h-4 w-4 mr-2" /> {isExporting ? 'Exporting...' : 'Export JPG'}
              </Button>
            )}
          </div>
          <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
        </div>
      </header>

      <div className="max-w-[1400px] mx-auto p-6">
        {/* Side-by-Side Comparison */}
        {originalImage ? (
          <div className="space-y-6">
            {/* Image Comparison Area */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-in" style={{ animationDelay: '0.1s' }}>
              {/* Original Image */}
              <div
                className={`overflow-hidden rounded-2xl border-2 bg-card shadow-sm cursor-pointer hover-lift transition-all ${
                  isDragging ? 'border-foreground bg-foreground/5' : 'border-border/50'
                }`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                title="Click or drop image to replace"
              >
                <div className="px-4 py-3 border-b border-border/30 bg-muted/30">
                  <p className="text-xs font-medium text-muted-foreground uppercase">Original</p>
                </div>
                <div className="bg-[#0a0a0a] min-h-[400px] flex items-center justify-center p-4">
                  <img
                    src={originalImage.src}
                    alt="Original"
                    className={`max-w-full max-h-[500px] object-contain transition-opacity ${isDragging ? 'opacity-50' : ''}`}
                  />
                </div>
              </div>

              {/* Filtered Image */}
              <div className="overflow-hidden rounded-2xl border border-border/50 bg-card shadow-sm hover-lift">
                <div className="px-4 py-3 border-b border-border/30 bg-muted/30 flex items-center justify-between">
                  <p className="text-xs font-medium text-muted-foreground uppercase">Filtered</p>
                  <span className="text-xs font-medium text-foreground">{selectedFilter.name}</span>
                </div>
                <div className="bg-[#0a0a0a] min-h-[400px] flex items-center justify-center p-4">
                  {processedUrl ? (
                    <img
                      src={processedUrl}
                      alt="Filtered"
                      className="max-w-full max-h-[500px] object-contain transition-smooth"
                    />
                  ) : (
                    <div className="text-muted-foreground text-sm">Processing...</div>
                  )}
                </div>
              </div>
            </div>

            {/* Filter Strip */}
            <div className="animate-in" style={{ animationDelay: '0.2s' }}>
              <p className="text-xs font-medium text-muted-foreground uppercase mb-4">Filters</p>
              <div className="flex gap-3 overflow-x-auto pb-2">
                {allFilters.map((filter) => {
                  const sortedGradient = [...filter.gradient].sort((a, b) => a.position - b.position)
                  const isCustom = filter.id.startsWith('custom-')
                  return (
                    <div key={filter.id} className="relative group/filter flex-shrink-0">
                      <button
                        onClick={() => setSelectedFilterId(filter.id)}
                        className={`rounded-xl overflow-hidden border-2 transition-all duration-200 hover:scale-105 ${
                          selectedFilterId === filter.id
                            ? 'border-foreground ring-2 ring-foreground/20 ring-offset-2 ring-offset-background'
                            : 'border-border/50 hover:border-foreground/30'
                        }`}
                      >
                        {/* 3 Color Blocks */}
                        <div className="flex h-14 w-20">
                          <div className="flex-1" style={{ backgroundColor: sortedGradient[0]?.color }} />
                          <div className="flex-1" style={{ backgroundColor: sortedGradient[1]?.color }} />
                          <div className="flex-1" style={{ backgroundColor: sortedGradient[2]?.color }} />
                        </div>
                        {/* Filter Name */}
                        <div className={`px-2 py-1.5 text-center transition-colors ${
                          selectedFilterId === filter.id ? 'bg-foreground text-background' : 'bg-card text-foreground'
                        }`}>
                          <p className="text-[11px] font-medium">{filter.name}</p>
                        </div>
                      </button>
                      {/* Delete button for custom filters */}
                      {isCustom && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            deleteCustomFilter(filter.id)
                          }}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-foreground text-background flex items-center justify-center opacity-0 group-hover/filter:opacity-100 transition-opacity hover:bg-red-500"
                          title="Delete filter"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )
                })}
                {/* Add Custom Filter Button */}
                <button
                  onClick={() => setShowFilterModal(true)}
                  className="flex-shrink-0 w-20 h-[calc(3.5rem+1.625rem+4px)] rounded-xl border-2 border-dashed border-border/50 hover:border-foreground/30 flex items-center justify-center transition-all hover:bg-muted/30"
                  title="Add custom filter"
                >
                  <Plus className="h-5 w-5 text-muted-foreground" />
                </button>
              </div>
            </div>

            {/* Effect Controls */}
            <div className="animate-in grid grid-cols-2 md:grid-cols-4 gap-3" style={{ animationDelay: '0.3s' }}>
              <div className="rounded-xl border border-border/50 bg-card p-3">
                <p className="text-[10px] font-medium text-muted-foreground uppercase mb-2">Radial Blur</p>
                <div className="flex gap-1">
                  {(['low', 'medium', 'high'] as const).map((level) => (
                    <button
                      key={level}
                      onClick={() => setRadialBlurLevel(level)}
                      className={`flex-1 py-1.5 px-1 text-[10px] font-medium rounded-md transition-all ${
                        radialBlurLevel === level
                          ? 'bg-foreground text-background'
                          : 'bg-muted/50 text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      {level.charAt(0).toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-border/50 bg-card p-3">
                <p className="text-[10px] font-medium text-muted-foreground uppercase mb-2">Gaussian Blur</p>
                <div className="flex gap-1">
                  {(['low', 'medium', 'high'] as const).map((level) => (
                    <button
                      key={level}
                      onClick={() => setGaussianBlurLevel(level)}
                      className={`flex-1 py-1.5 px-1 text-[10px] font-medium rounded-md transition-all ${
                        gaussianBlurLevel === level
                          ? 'bg-foreground text-background'
                          : 'bg-muted/50 text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      {level.charAt(0).toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-border/50 bg-card p-3">
                <p className="text-[10px] font-medium text-muted-foreground uppercase mb-2">Perspective</p>
                <div className="flex gap-1">
                  {(['low', 'medium', 'high'] as const).map((level) => (
                    <button
                      key={level}
                      onClick={() => setPerspectiveLevel(level)}
                      className={`flex-1 py-1.5 px-1 text-[10px] font-medium rounded-md transition-all ${
                        perspectiveLevel === level
                          ? 'bg-foreground text-background'
                          : 'bg-muted/50 text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      {level.charAt(0).toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-border/50 bg-card p-3">
                <p className="text-[10px] font-medium text-muted-foreground uppercase mb-2">Noise</p>
                <div className="flex gap-1">
                  {(['low', 'medium', 'high'] as const).map((level) => (
                    <button
                      key={level}
                      onClick={() => setNoiseLevel(level)}
                      className={`flex-1 py-1.5 px-1 text-[10px] font-medium rounded-md transition-all ${
                        noiseLevel === level
                          ? 'bg-foreground text-background'
                          : 'bg-muted/50 text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      {level.charAt(0).toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Contrast & Gradient Row */}
            <div className="animate-in grid grid-cols-1 md:grid-cols-2 gap-3" style={{ animationDelay: '0.4s' }}>
              {/* Contrast Slider */}
              <div className="rounded-xl border border-border/50 bg-card p-4">
                <div className="flex justify-between items-center mb-3">
                  <p className="text-xs font-medium text-muted-foreground uppercase">Contrast</p>
                  <span className="text-xs font-mono text-foreground/70">{contrastValue}%</span>
                </div>
                <Slider
                  value={[contrastValue]}
                  onValueChange={([v]) => setContrastValue(v)}
                  min={0}
                  max={100}
                  step={5}
                />
              </div>

              {/* Gradient Position Editor */}
              <div className="rounded-xl border border-border/50 bg-card p-4">
                <div className="flex justify-between items-center mb-3">
                  <p className="text-xs font-medium text-muted-foreground uppercase">Gradient</p>
                  <div className="flex gap-2 text-xs font-mono text-foreground/70">
                    <span>{gradientPositions[0]}</span>
                    <span>·</span>
                    <span>{gradientPositions[1]}</span>
                    <span>·</span>
                    <span>{gradientPositions[2]}</span>
                  </div>
                </div>
                {/* Gradient bar with draggable handles */}
                <div
                  className="relative h-6 rounded-md cursor-pointer"
                  style={{ background: stopsToGradientCSS(customGradient) }}
                  ref={(el) => {
                    if (el) el.dataset.gradientBar = 'true'
                  }}
                  onMouseDown={(e) => {
                    const bar = e.currentTarget
                    const rect = bar.getBoundingClientRect()
                    const handleDrag = (index: number) => (moveEvent: MouseEvent) => {
                      const x = Math.max(0, Math.min(moveEvent.clientX - rect.left, rect.width))
                      const percent = Math.round((x / rect.width) * 100)
                      setGradientPositions(prev => {
                        const updated = [...prev] as [number, number, number]
                        const minGap = 5
                        if (index === 0) {
                          updated[0] = Math.max(0, Math.min(percent, prev[1] - minGap))
                        } else if (index === 1) {
                          updated[1] = Math.max(prev[0] + minGap, Math.min(percent, prev[2] - minGap))
                        } else {
                          updated[2] = Math.max(prev[1] + minGap, Math.min(percent, 100))
                        }
                        return updated
                      })
                    }
                    // Check if clicked on a handle
                    const target = e.target as HTMLElement
                    const handleIndex = target.dataset.handleIndex
                    if (handleIndex !== undefined) {
                      const index = parseInt(handleIndex)
                      const onMove = handleDrag(index)
                      const onUp = () => {
                        document.removeEventListener('mousemove', onMove)
                        document.removeEventListener('mouseup', onUp)
                      }
                      document.addEventListener('mousemove', onMove)
                      document.addEventListener('mouseup', onUp)
                    }
                  }}
                >
                  {/* Handles */}
                  {selectedFilter.gradient
                    .sort((a, b) => a.position - b.position)
                    .map((stop, i) => (
                      <div
                        key={stop.id}
                        data-handle-index={i}
                        className="absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 border-white shadow-md cursor-grab active:cursor-grabbing hover:scale-110 transition-transform"
                        style={{
                          left: `${gradientPositions[i]}%`,
                          transform: `translate(-50%, -50%)`,
                          backgroundColor: stop.color,
                          boxShadow: '0 1px 3px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.3)'
                        }}
                      />
                    ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Upload Area (when no image) */
          <div className="animate-in" style={{ animationDelay: '0.1s' }}>
            <div className="overflow-hidden rounded-2xl border border-border/50 bg-card shadow-sm">
              <div
                className={`min-h-[500px] flex flex-col items-center justify-center transition-all duration-300 ${isDragging ? 'bg-foreground/[0.02]' : 'bg-muted/30'}`}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
              >
                <div className={`p-6 rounded-2xl mb-6 transition-all duration-300 ${isDragging ? 'bg-foreground/10 scale-110' : 'bg-muted'}`}>
                  <ImageIcon className={`h-10 w-10 transition-colors ${isDragging ? 'text-foreground' : 'text-muted-foreground'}`} />
                </div>
                <p className="text-muted-foreground mb-1 text-sm">Drop an image to start</p>
                <p className="text-muted-foreground/60 text-xs mb-6">or</p>
                <Button variant="outline" onClick={() => fileInputRef.current?.click()} className="hover-lift">
                  Browse files
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <canvas ref={canvasRef} style={{ display: 'none' }} />

      {/* Custom Filter Modal */}
      {showFilterModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50" onClick={() => setShowFilterModal(false)}>
          <div className="bg-background border border-border rounded-2xl p-6 w-full max-w-sm shadow-xl" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold mb-4">Create Custom Filter</h2>

            {/* Filter Name */}
            <div className="mb-4">
              <label className="text-xs font-medium text-muted-foreground uppercase block mb-2">Filter Name</label>
              <input
                type="text"
                value={newFilterName}
                onChange={(e) => setNewFilterName(e.target.value)}
                placeholder="My Filter"
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-foreground/20"
              />
            </div>

            {/* Color Pickers */}
            <div className="mb-4">
              <label className="text-xs font-medium text-muted-foreground uppercase block mb-2">Gradient Colors</label>
              <div className="flex gap-3">
                {(['Dark', 'Mid', 'Light'] as const).map((label, i) => (
                  <div key={label} className="flex-1">
                    <p className="text-[10px] text-muted-foreground mb-1 text-center">{label}</p>
                    <div className="relative">
                      <input
                        type="color"
                        value={newFilterColors[i]}
                        onChange={(e) => {
                          const colors = [...newFilterColors] as [string, string, string]
                          colors[i] = e.target.value
                          setNewFilterColors(colors)
                        }}
                        className="w-full h-12 rounded-lg cursor-pointer border border-border"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Preview */}
            <div className="mb-6">
              <label className="text-xs font-medium text-muted-foreground uppercase block mb-2">Preview</label>
              <div
                className="h-8 rounded-lg"
                style={{ background: `linear-gradient(to right, ${newFilterColors[0]}, ${newFilterColors[1]}, ${newFilterColors[2]})` }}
              />
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <Button variant="outline" onClick={() => setShowFilterModal(false)} className="flex-1">
                Cancel
              </Button>
              <Button onClick={createCustomFilter} disabled={!newFilterName.trim()} className="flex-1">
                Create
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

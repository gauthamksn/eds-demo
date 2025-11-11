/**
 * Visual Globe - Interactive 3D Globe Visualization
 * Displays city data with Three.js
 */

// Configuration constants
const CONFIG = {
  GLOBE: {
    RADIUS: 1,
    SEGMENTS: 64,
    WIREFRAME_SEGMENTS: 32,
    GLOW_SCALE: 1.05,
  },
  MARKERS: {
    BASE_SIZE: 0.02,
    SIZE_VARIATION: 0.03,
    POSITION_RADIUS: 1.02,
    GLOW_MULTIPLIER: 1.8,
    GLOW_OPACITY: 0.15,
  },
  CAMERA: {
    FOV: 60,
    NEAR: 0.1,
    FAR: 1000,
    DISTANCE: 3,
    MAX_VERTICAL_ROTATION: Math.PI / 3,
  },
  ANIMATION: {
    AUTO_ROTATE_SPEED: 0.001,
    DAMPING_FACTOR: 0.05,
    DRAG_SENSITIVITY: 0.005,
    PULSE_SPEED: 2,
    PULSE_AMOUNT: 0.15,
    GLOW_PULSE_SPEED: 1.5,
    GLOW_PULSE_AMOUNT: 0.2,
  },
  STARS: {
    COUNT: 2000,
    SIZE: 0.02,
    SPREAD: 20,
    ROTATION_SPEED: 0.0001,
  },
  COLORS: {
    BACKGROUND: 0x1a1a1a,
    GLOBE: 0x2a2a2a,
    GLOBE_EMISSIVE: 0x111111,
    GLOBE_SPECULAR: 0x333333,
    WIREFRAME: 0x00ffff,
    GLOW: 0x00ffff,
    MARKER_PRIMARY: 0x00ffff,
    MARKER_SECONDARY: 0xff0055,
    STARS: 0xffffff,
  },
  DATA: {
    FETCH_TIMEOUT: 10000,
    DEFAULT_LIMIT: 20,
  },
};

let THREE = null;
let globeInstance = null;

/**
 * Main decorator function for the visual-globe block
 * @param {HTMLElement} block - The block element to decorate
 */
export default async function decorate(block) {
  const dataUrl = block.querySelector('a')?.getAttribute('href') || '/blocks/visual-globe/sample-data.json';
  block.textContent = '';

  const { container, canvasContainer, overlay, loadingState } = createDOM();
  block.appendChild(container);

  try {
    // Load and process data
    updateLoadingState(loadingState, 'Loading data...');
    const cityData = await fetchAndProcessData(dataUrl);

    if (!cityData || cityData.length === 0) {
      throw new Error('No valid city data found');
    }

    // Create UI components
    const kpiSection = createKPISection(cityData);
    const filterSection = createFilterSection();
    const tooltip = createTooltip();

    overlay.appendChild(kpiSection);
    overlay.appendChild(filterSection);
    overlay.appendChild(tooltip);

    // Lazy load Three.js
    updateLoadingState(loadingState, 'Loading 3D engine...');
    THREE = await import('../../scripts/threejs/three.module.js');

    updateLoadingState(loadingState, 'Initializing globe...');

    // Initialize globe with delay for proper DOM layout
    await waitForDOMReady();
    loadingState.remove();

    globeInstance = new GlobeVisualization(canvasContainer, cityData, tooltip, filterSection);
    globeInstance.init();
  } catch (error) {
    handleError(loadingState, error);
  }
}

/**
 * Create DOM structure
 * @returns {Object} DOM elements
 */
function createDOM() {
  const container = createElement('div', 'globe-container');
  const canvasContainer = createElement('div', 'canvas-container');
  const overlay = createElement('div', 'globe-overlay');
  const loadingState = createLoadingState();

  canvasContainer.appendChild(loadingState);
  container.appendChild(canvasContainer);
  container.appendChild(overlay);

  return { container, canvasContainer, overlay, loadingState };
}

/**
 * Create loading state element
 * @returns {HTMLElement} Loading element
 */
function createLoadingState() {
  const loading = createElement('div', 'globe-loading');
  loading.innerHTML = `
    <div class="loading-content">
      <div class="loading-spinner"></div>
      <div class="loading-text">Initializing...</div>
    </div>
  `;
  return loading;
}

/**
 * Update loading state text
 * @param {HTMLElement} loadingElement - Loading element
 * @param {string} text - Status text
 * @param {boolean} isError - Whether this is an error state
 */
function updateLoadingState(loadingElement, text, isError = false) {
  const textElement = loadingElement?.querySelector('.loading-text');
  if (textElement) {
    textElement.textContent = text;
    if (isError) {
      textElement.style.color = '#FF0055';
    }
  }
}

/**
 * Fetch and process city data
 * @param {string} url - Data URL
 * @returns {Promise<Array>} Processed city data
 */
async function fetchAndProcessData(url) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), CONFIG.DATA.FETCH_TIMEOUT);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);

    let data = await response.json();
    clearTimeout(timeoutId);

    // Handle different data formats
    const rawData = data.data || data;
    const limitedData = Array.isArray(rawData) ? rawData.slice(0, CONFIG.DATA.DEFAULT_LIMIT) : [];

    // Parse and validate
    return limitedData
      .map((city) => ({
        city: city.city || 'Unknown',
        country: city.country || 'Unknown',
        lat: parseFloat(city.lat) || 0,
        lng: parseFloat(city.lng) || 0,
        views: parseInt(city.views, 10) || 0,
        likes: parseInt(city.likes, 10) || 0,
        avgTime: parseFloat(city.avgTime) || 0,
      }))
      .filter((city) => city.lat !== 0 && city.lng !== 0);
  } catch (error) {
    clearTimeout(timeoutId);
    throw new Error(`Failed to load data: ${error.message}`);
  }
}

/**
 * Create KPI section
 * @param {Array} data - City data
 * @returns {HTMLElement} KPI section element
 */
function createKPISection(data) {
  const section = createElement('div', 'kpi-section');

  const totalViews = data.reduce((sum, city) => sum + (city.views || 0), 0);
  const totalLikes = data.reduce((sum, city) => sum + (city.likes || 0), 0);
  const avgTime =
    data.length > 0 ? (data.reduce((sum, city) => sum + (city.avgTime || 0), 0) / data.length).toFixed(1) : '0.0';

  const kpis = [
    { label: 'Total Views', value: formatNumber(totalViews), trend: '+12%', color: '#00FFFF' },
    { label: 'Total Likes', value: formatNumber(totalLikes), trend: '+8%', color: '#FF0055' },
    { label: 'Avg Time', value: `${avgTime}m`, trend: '+5%', color: '#00FFFF' },
    { label: 'Cities', value: data.length, trend: '', color: '#FF0055' },
  ];

  kpis.forEach((kpi) => {
    const card = createElement('div', 'kpi-card');
    card.innerHTML = `
      <div class="kpi-label">${kpi.label}</div>
      <div class="kpi-value" style="color: ${kpi.color}">${kpi.value}</div>
      ${kpi.trend ? `<div class="kpi-trend">↗ ${kpi.trend}</div>` : ''}
    `;
    section.appendChild(card);
  });

  return section;
}

/**
 * Create filter section
 * @returns {HTMLElement} Filter section element
 */
function createFilterSection() {
  const section = createElement('div', 'filter-section');
  const title = createElement('div', 'filter-title');
  title.textContent = 'Metric View';
  section.appendChild(title);

  const filters = ['views', 'likes', 'avgTime'];
  const labels = { views: 'Views', likes: 'Likes', avgTime: 'Avg Time' };

  filters.forEach((filter) => {
    const btn = createElement('button', 'filter-btn');
    btn.dataset.filter = filter;
    btn.textContent = labels[filter];
    if (filter === 'views') btn.classList.add('active');
    section.appendChild(btn);
  });

  return section;
}

/**
 * Create tooltip element
 * @returns {HTMLElement} Tooltip element
 */
function createTooltip() {
  const tooltip = createElement('div', 'globe-tooltip');
  tooltip.style.display = 'none';
  return tooltip;
}

/**
 * Format number for display
 * @param {number} num - Number to format
 * @returns {string} Formatted number
 */
function formatNumber(num) {
  const n = Number(num);
  if (isNaN(n)) return '0';
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
  return Math.round(n).toString();
}

/**
 * Create HTML element with class
 * @param {string} tag - HTML tag
 * @param {string} className - CSS class name
 * @returns {HTMLElement} Created element
 */
function createElement(tag, className) {
  const el = document.createElement(tag);
  el.classList.add(className);
  return el;
}

/**
 * Wait for DOM to be ready
 * @returns {Promise<void>}
 */
function waitForDOMReady() {
  return new Promise((resolve) => {
    // Double RAF to ensure layout is complete
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(resolve, 150);
      });
    });
  });
}

/**
 * Handle error display
 * @param {HTMLElement} loadingElement - Loading element
 * @param {Error} error - Error object
 */
function handleError(loadingElement, error) {
  updateLoadingState(loadingElement, 'Error loading globe', true);
  // eslint-disable-next-line no-console
  console.error('Globe initialization error:', error);
}

/**
 * Globe Visualization Class
 * Manages the Three.js scene and interactions
 */
class GlobeVisualization {
  constructor(container, cityData, tooltip, filterSection) {
    this.container = container;
    this.cityData = cityData;
    this.tooltip = tooltip;
    this.filterSection = filterSection;

    // State
    this.currentMetric = 'views';
    this.cityMarkers = [];
    this.isDragging = false;
    this.autoRotate = true;

    // Animation state
    this.targetRotationY = 0;
    this.currentRotationY = 0;
    this.targetCameraRotationX = 0;
    this.cameraRotationX = 0;
    this.previousMouseX = 0;
    this.previousMouseY = 0;

    // Three.js objects
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.animationId = null;

    // Bind methods
    this.animate = this.animate.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onMouseDown = this.onMouseDown.bind(this);
    this.onMouseDrag = this.onMouseDrag.bind(this);
    this.onMouseUp = this.onMouseUp.bind(this);
    this.onWindowResize = this.onWindowResize.bind(this);
  }

  /**
   * Initialize the globe visualization
   */
  init() {
    this.setupScene();
    this.createGlobe();
    this.createStars();
    this.updateCityMarkers();
    this.setupEventListeners();
    this.startAnimation();

    // Force resize after initialization to ensure correct dimensions
    requestAnimationFrame(() => {
      this.onWindowResize();
    });
  }

  /**
   * Setup Three.js scene
   */
  setupScene() {
    // Get container dimensions - ensure we have valid dimensions
    let width = this.container.clientWidth;
    let height = this.container.clientHeight;

    // Fallback to window dimensions if container not yet sized
    if (!width || width === 0) width = window.innerWidth;
    if (!height || height === 0) height = window.innerHeight;

    // Ensure minimum dimensions to avoid division by zero
    width = Math.max(width, 300);
    height = Math.max(height, 300);

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.COLORS.BACKGROUND);

    // Camera - centered on globe
    this.camera = new THREE.PerspectiveCamera(CONFIG.CAMERA.FOV, width / height, CONFIG.CAMERA.NEAR, CONFIG.CAMERA.FAR);
    this.camera.position.set(0, 0, CONFIG.CAMERA.DISTANCE);
    this.camera.lookAt(0, 0, 0);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // Limit for performance
    this.container.appendChild(this.renderer.domElement);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(ambientLight);

    const pointLight = new THREE.PointLight(0xffffff, 1);
    pointLight.position.set(5, 5, 5);
    this.scene.add(pointLight);
  }

  /**
   * Create globe mesh with wireframe and glow
   */
  createGlobe() {
    // Main globe
    const globeGeometry = new THREE.SphereGeometry(CONFIG.GLOBE.RADIUS, CONFIG.GLOBE.SEGMENTS, CONFIG.GLOBE.SEGMENTS);
    const globeMaterial = new THREE.MeshPhongMaterial({
      color: CONFIG.COLORS.GLOBE,
      emissive: CONFIG.COLORS.GLOBE_EMISSIVE,
      specular: CONFIG.COLORS.GLOBE_SPECULAR,
      shininess: 15,
      transparent: true,
      opacity: 0.95,
    });
    this.globe = new THREE.Mesh(globeGeometry, globeMaterial);
    this.scene.add(this.globe);

    // Wireframe
    const wireframeGeometry = new THREE.SphereGeometry(
      CONFIG.GLOBE.RADIUS * 1.002,
      CONFIG.GLOBE.WIREFRAME_SEGMENTS,
      CONFIG.GLOBE.WIREFRAME_SEGMENTS,
    );
    const wireframeMaterial = new THREE.MeshBasicMaterial({
      color: CONFIG.COLORS.WIREFRAME,
      wireframe: true,
      transparent: true,
      opacity: 0.1,
    });
    this.wireframe = new THREE.Mesh(wireframeGeometry, wireframeMaterial);
    this.scene.add(this.wireframe);

    // Glow effect
    this.glow = this.createGlowMesh();
    this.scene.add(this.glow);
  }

  /**
   * Create glow mesh with custom shader
   * @returns {THREE.Mesh} Glow mesh
   */
  createGlowMesh() {
    const glowGeometry = new THREE.SphereGeometry(CONFIG.GLOBE.RADIUS * CONFIG.GLOBE.GLOW_SCALE, 32, 32);
    const glowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        color: { value: new THREE.Color(CONFIG.COLORS.GLOW) },
      },
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 color;
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.7 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.0);
          gl_FragColor = vec4(color, 1.0) * intensity;
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
    });
    return new THREE.Mesh(glowGeometry, glowMaterial);
  }

  /**
   * Create background stars
   */
  createStars() {
    const starGeometry = new THREE.BufferGeometry();
    const starVertices = [];

    for (let i = 0; i < CONFIG.STARS.COUNT; i++) {
      const x = (Math.random() - 0.5) * CONFIG.STARS.SPREAD;
      const y = (Math.random() - 0.5) * CONFIG.STARS.SPREAD;
      const z = (Math.random() - 0.5) * CONFIG.STARS.SPREAD;
      starVertices.push(x, y, z);
    }

    starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starVertices, 3));
    const starMaterial = new THREE.PointsMaterial({
      color: CONFIG.COLORS.STARS,
      size: CONFIG.STARS.SIZE,
    });
    this.stars = new THREE.Points(starGeometry, starMaterial);
    this.scene.add(this.stars);
  }

  /**
   * Update city markers based on current metric
   */
  updateCityMarkers() {
    // Remove existing markers
    this.cityMarkers.forEach((marker) => {
      this.scene.remove(marker.mesh);
      if (marker.glow) this.scene.remove(marker.glow);
    });
    this.cityMarkers = [];

    // Create new markers
    const maxValue = Math.max(...this.cityData.map((c) => Number(c[this.currentMetric]) || 0));

    this.cityData.forEach((city) => {
      if (!city.lat || !city.lng) return;

      const marker = this.createCityMarker(city, maxValue);
      this.cityMarkers.push(marker);
    });
  }

  /**
   * Create a single city marker
   * @param {Object} city - City data
   * @param {number} maxValue - Maximum value for normalization
   * @returns {Object} Marker object
   */
  createCityMarker(city, maxValue) {
    // Convert lat/lng to 3D coordinates
    const { x, y, z } = this.latLngToVector3(city.lat, city.lng);

    // Calculate size based on metric value
    const value = Number(city[this.currentMetric]) || 0;
    const normalizedValue = maxValue > 0 ? value / maxValue : 0;
    const sphereSize = CONFIG.MARKERS.BASE_SIZE + normalizedValue * CONFIG.MARKERS.SIZE_VARIATION;

    // Determine color
    const color = this.currentMetric === 'likes' ? CONFIG.COLORS.MARKER_SECONDARY : CONFIG.COLORS.MARKER_PRIMARY;

    // Create main sphere
    const sphereGeometry = new THREE.SphereGeometry(sphereSize, 16, 16);
    const sphereMaterial = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
    });
    const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
    sphere.position.set(
      x * CONFIG.MARKERS.POSITION_RADIUS,
      y * CONFIG.MARKERS.POSITION_RADIUS,
      z * CONFIG.MARKERS.POSITION_RADIUS,
    );
    sphere.userData = city;
    this.scene.add(sphere);

    // Create glow halo
    const glowGeometry = new THREE.SphereGeometry(sphereSize * CONFIG.MARKERS.GLOW_MULTIPLIER, 16, 16);
    const glowMaterial = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: CONFIG.MARKERS.GLOW_OPACITY,
    });
    const glow = new THREE.Mesh(glowGeometry, glowMaterial);
    glow.position.copy(sphere.position);
    glow.userData = city;
    this.scene.add(glow);

    return { mesh: sphere, glow, city };
  }

  /**
   * Convert latitude/longitude to 3D vector
   * @param {number} lat - Latitude
   * @param {number} lng - Longitude
   * @returns {Object} x, y, z coordinates
   */
  latLngToVector3(lat, lng) {
    const phi = (90 - lat) * (Math.PI / 180);
    const theta = (lng + 180) * (Math.PI / 180);

    return {
      x: -Math.sin(phi) * Math.cos(theta),
      y: Math.cos(phi),
      z: Math.sin(phi) * Math.sin(theta),
    };
  }

  /**
   * Setup event listeners
   */
  setupEventListeners() {
    // Filter buttons
    this.filterSection.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.filterSection.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentMetric = btn.dataset.filter;
        this.updateCityMarkers();
      });
    });

    // Mouse events
    this.container.addEventListener('mousemove', this.onMouseMove);
    this.container.addEventListener('mousedown', this.onMouseDown);
    this.container.addEventListener('mousemove', this.onMouseDrag);
    this.container.addEventListener('mouseup', this.onMouseUp);
    this.container.addEventListener('mouseleave', this.onMouseUp);

    // Window resize
    window.addEventListener('resize', this.onWindowResize);
  }

  /**
   * Handle mouse move for tooltips
   * @param {MouseEvent} event - Mouse event
   */
  onMouseMove(event) {
    if (this.isDragging) {
      this.tooltip.style.display = 'none';
      return;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const intersects = this.raycaster.intersectObjects(this.cityMarkers.flatMap((m) => [m.mesh, m.glow]));

    if (intersects.length > 0) {
      const city = intersects[0].object.userData;
      this.showTooltip(event, city);
    } else {
      this.hideTooltip();
    }
  }

  /**
   * Show tooltip with city data
   * @param {MouseEvent} event - Mouse event
   * @param {Object} city - City data
   */
  showTooltip(event, city) {
    this.tooltip.style.display = 'block';
    this.tooltip.style.left = `${event.clientX + 15}px`;
    this.tooltip.style.top = `${event.clientY + 15}px`;
    this.tooltip.innerHTML = `
      <div class="tooltip-city">${city.city}, ${city.country}</div>
      <div class="tooltip-stat">Views: ${formatNumber(city.views)}</div>
      <div class="tooltip-stat">Likes: ${formatNumber(city.likes)}</div>
      <div class="tooltip-stat">Avg Time: ${city.avgTime}m</div>
    `;
  }

  /**
   * Hide tooltip
   */
  hideTooltip() {
    this.tooltip.style.display = 'none';
  }

  /**
   * Handle mouse down for drag start
   * @param {MouseEvent} event - Mouse event
   */
  onMouseDown(event) {
    this.isDragging = true;
    this.autoRotate = false;
    this.previousMouseX = event.clientX;
    this.previousMouseY = event.clientY;
    this.renderer.domElement.style.cursor = 'grabbing';
  }

  /**
   * Handle mouse drag
   * @param {MouseEvent} event - Mouse event
   */
  onMouseDrag(event) {
    if (!this.isDragging) return;

    const deltaX = event.clientX - this.previousMouseX;
    const deltaY = event.clientY - this.previousMouseY;

    this.targetRotationY -= deltaX * CONFIG.ANIMATION.DRAG_SENSITIVITY;
    this.targetCameraRotationX += deltaY * CONFIG.ANIMATION.DRAG_SENSITIVITY;

    // Clamp vertical rotation
    this.targetCameraRotationX = Math.max(
      -CONFIG.CAMERA.MAX_VERTICAL_ROTATION,
      Math.min(CONFIG.CAMERA.MAX_VERTICAL_ROTATION, this.targetCameraRotationX),
    );

    this.previousMouseX = event.clientX;
    this.previousMouseY = event.clientY;
  }

  /**
   * Handle mouse up for drag end
   */
  onMouseUp() {
    this.isDragging = false;
    this.autoRotate = true;
    this.renderer.domElement.style.cursor = 'grab';
  }

  /**
   * Handle window resize
   */
  onWindowResize() {
    // Get current container dimensions
    let width = this.container.clientWidth;
    let height = this.container.clientHeight;

    // Fallback if container dimensions not available
    if (!width || width === 0) width = window.innerWidth;
    if (!height || height === 0) height = window.innerHeight;

    // Ensure minimum dimensions
    width = Math.max(width, 300);
    height = Math.max(height, 300);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  /**
   * Start animation loop
   */
  startAnimation() {
    this.renderer.render(this.scene, this.camera);
    this.animationId = requestAnimationFrame(this.animate);
  }

  /**
   * Animation loop
   */
  animate() {
    this.animationId = requestAnimationFrame(this.animate);

    // Auto-rotation
    if (this.autoRotate) {
      this.targetRotationY += CONFIG.ANIMATION.AUTO_ROTATE_SPEED;
    }

    // Smooth damping
    this.currentRotationY += (this.targetRotationY - this.currentRotationY) * CONFIG.ANIMATION.DAMPING_FACTOR;
    this.cameraRotationX += (this.targetCameraRotationX - this.cameraRotationX) * CONFIG.ANIMATION.DAMPING_FACTOR;

    // Update camera position
    this.updateCameraPosition();

    // Update globe rotation
    this.wireframe.rotation.y = this.currentRotationY;
    this.glow.rotation.y = this.currentRotationY;

    // Star rotation
    this.stars.rotation.y += CONFIG.STARS.ROTATION_SPEED;

    // Marker pulsing animation
    this.animateMarkers();

    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Update camera position based on rotation
   */
  updateCameraPosition() {
    const distance = CONFIG.CAMERA.DISTANCE;
    this.camera.position.x = Math.sin(this.currentRotationY) * Math.cos(this.cameraRotationX) * distance;
    this.camera.position.y = Math.sin(this.cameraRotationX) * distance;
    this.camera.position.z = Math.cos(this.currentRotationY) * Math.cos(this.cameraRotationX) * distance;
    this.camera.lookAt(0, 0, 0);
  }

  /**
   * Animate markers with pulsing effect
   */
  animateMarkers() {
    const time = Date.now() * 0.001;

    this.cityMarkers.forEach((marker, i) => {
      const pulse =
        Math.sin(time * CONFIG.ANIMATION.PULSE_SPEED + i * 0.5) * CONFIG.ANIMATION.PULSE_AMOUNT +
        (1 - CONFIG.ANIMATION.PULSE_AMOUNT);
      marker.mesh.scale.set(pulse, pulse, pulse);

      if (marker.glow) {
        const glowPulse =
          Math.sin(time * CONFIG.ANIMATION.GLOW_PULSE_SPEED + i * 0.3) * CONFIG.ANIMATION.GLOW_PULSE_AMOUNT +
          (1 - CONFIG.ANIMATION.GLOW_PULSE_AMOUNT);
        marker.glow.scale.set(glowPulse, glowPulse, glowPulse);
      }
    });
  }

  /**
   * Cleanup resources
   */
  dispose() {
    // Cancel animation
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
    }

    // Remove event listeners
    this.container.removeEventListener('mousemove', this.onMouseMove);
    this.container.removeEventListener('mousedown', this.onMouseDown);
    this.container.removeEventListener('mousemove', this.onMouseDrag);
    this.container.removeEventListener('mouseup', this.onMouseUp);
    this.container.removeEventListener('mouseleave', this.onMouseUp);
    window.removeEventListener('resize', this.onWindowResize);

    // Dispose Three.js objects
    this.cityMarkers.forEach((marker) => {
      marker.mesh.geometry.dispose();
      marker.mesh.material.dispose();
      if (marker.glow) {
        marker.glow.geometry.dispose();
        marker.glow.material.dispose();
      }
    });

    if (this.globe) {
      this.globe.geometry.dispose();
      this.globe.material.dispose();
    }

    if (this.wireframe) {
      this.wireframe.geometry.dispose();
      this.wireframe.material.dispose();
    }

    if (this.glow) {
      this.glow.geometry.dispose();
      this.glow.material.dispose();
    }

    if (this.stars) {
      this.stars.geometry.dispose();
      this.stars.material.dispose();
    }

    if (this.renderer) {
      this.renderer.dispose();
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

let THREE = null;

export default async function decorate(block) {
  const dataUrl = block.querySelector('a')?.getAttribute('href') || '/blocks/visual-globe/sample-data.json';
  console.log('dataUrl', dataUrl);
  block.textContent = '';

  // Create container structure
  const container = document.createElement('div');
  container.classList.add('globe-container');

  const canvasContainer = document.createElement('div');
  canvasContainer.classList.add('canvas-container');

  const overlay = document.createElement('div');
  overlay.classList.add('globe-overlay');

  // Create loading state
  const loadingState = createLoadingState();
  canvasContainer.appendChild(loadingState);

  container.appendChild(canvasContainer);
  container.appendChild(overlay);
  block.appendChild(container);

  // Lazy load data and Three.js
  try {
    updateLoadingState(loadingState, 'Loading data...');
    const response = await fetch(dataUrl);
    let cityData = await response.json();
    cityData = cityData.data.slice(0, 10) || cityData;

    // Parse string values to numbers and validate
    cityData = cityData
      .map((city) => ({
        ...city,
        lat: parseFloat(city.lat) || 0,
        lng: parseFloat(city.lng) || 0,
        views: parseInt(city.views, 10) || 0,
        likes: parseInt(city.likes, 10) || 0,
        avgTime: parseFloat(city.avgTime) || 0,
      }))
      .filter((city) => city.lat !== 0 && city.lng !== 0); // Filter out invalid coordinates

    console.log('Parsed city data:', cityData);

    // Create UI elements after data is loaded
    const kpiSection = createKPISection(cityData);
    overlay.appendChild(kpiSection);

    const filterSection = createFilterSection();
    overlay.appendChild(filterSection);

    const tooltip = document.createElement('div');
    tooltip.classList.add('globe-tooltip');
    tooltip.style.display = 'none';
    overlay.appendChild(tooltip);

    // Lazy load Three.js
    updateLoadingState(loadingState, 'Loading 3D engine...');
    THREE = await import('../../scripts/threejs/three.module.js');

    updateLoadingState(loadingState, 'Initializing globe...');

    // Wait for DOM to be ready and container to have dimensions
    requestAnimationFrame(() => {
      setTimeout(() => {
        loadingState.remove();
        initGlobe(canvasContainer, cityData, tooltip, filterSection);
      }, 100);
    });
  } catch (error) {
    updateLoadingState(loadingState, 'Error loading globe', true);
    console.error('Failed to initialize globe:', error);
  }
}

function createLoadingState() {
  const loading = document.createElement('div');
  loading.classList.add('globe-loading');
  loading.innerHTML = `
    <div class="loading-content">
      <div class="loading-spinner"></div>
      <div class="loading-text">Initializing...</div>
    </div>
  `;
  return loading;
}

function updateLoadingState(loadingElement, text, isError = false) {
  const textElement = loadingElement.querySelector('.loading-text');
  if (textElement) {
    textElement.textContent = text;
    if (isError) {
      textElement.style.color = '#FF0055';
    }
  }
}

function createKPISection(data) {
  const section = document.createElement('div');
  section.classList.add('kpi-section');

  const totalViews = data.reduce((sum, city) => sum + (city.views || 0), 0);
  const totalLikes = data.reduce((sum, city) => sum + (city.likes || 0), 0);
  const avgTime =
    data.length > 0 ? (data.reduce((sum, city) => sum + (city.avgTime || 0), 0) / data.length).toFixed(1) : '0.0';

  console.log('KPI Calculations:', { totalViews, totalLikes, avgTime, cityCount: data.length });

  const kpis = [
    { label: 'Total Views', value: formatNumber(totalViews), trend: '+12%', color: '#00FFFF' },
    { label: 'Total Likes', value: formatNumber(totalLikes), trend: '+8%', color: '#FF0055' },
    { label: 'Avg Time', value: `${avgTime}m`, trend: '+5%', color: '#00FFFF' },
    { label: 'Cities', value: data.length, trend: '', color: '#FF0055' },
  ];

  kpis.forEach((kpi) => {
    const card = document.createElement('div');
    card.classList.add('kpi-card');
    card.innerHTML = `
      <div class="kpi-label">${kpi.label}</div>
      <div class="kpi-value" style="color: ${kpi.color}">${kpi.value}</div>
      ${kpi.trend ? `<div class="kpi-trend">↗ ${kpi.trend}</div>` : ''}
    `;
    section.appendChild(card);
  });

  return section;
}

function createFilterSection() {
  const section = document.createElement('div');
  section.classList.add('filter-section');

  const title = document.createElement('div');
  title.classList.add('filter-title');
  title.textContent = 'Metric View';
  section.appendChild(title);

  const filters = ['views', 'likes', 'avgTime'];
  const labels = { views: 'Views', likes: 'Likes', avgTime: 'Avg Time' };

  filters.forEach((filter) => {
    const btn = document.createElement('button');
    btn.classList.add('filter-btn');
    btn.dataset.filter = filter;
    btn.textContent = labels[filter];
    if (filter === 'views') btn.classList.add('active');
    section.appendChild(btn);
  });

  return section;
}

function formatNumber(num) {
  // Ensure num is a valid number
  const n = Number(num);
  if (isNaN(n)) return '0';

  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
  return Math.round(n).toString();
}

function initGlobe(container, cityData, tooltip, filterSection) {
  let currentMetric = 'views';
  let hoveredCity = null;

  // Ensure container has dimensions
  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  // Scene setup
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1a1a);

  // Camera setup
  const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 1000);
  camera.position.z = 3;

  // Renderer setup
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(width, height);
  renderer.setPixelRatio(window.devicePixelRatio);
  container.appendChild(renderer.domElement);

  // Lighting
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  scene.add(ambientLight);

  const pointLight = new THREE.PointLight(0xffffff, 1);
  pointLight.position.set(5, 5, 5);
  scene.add(pointLight);

  // Create Earth globe
  const globeGeometry = new THREE.SphereGeometry(1, 64, 64);
  const globeMaterial = new THREE.MeshPhongMaterial({
    color: 0x2a2a2a,
    emissive: 0x111111,
    specular: 0x333333,
    shininess: 15,
    transparent: true,
    opacity: 0.95,
  });
  const globe = new THREE.Mesh(globeGeometry, globeMaterial);
  scene.add(globe);

  // Add wireframe for detail
  const wireframeGeometry = new THREE.SphereGeometry(1.002, 32, 32);
  const wireframeMaterial = new THREE.MeshBasicMaterial({
    color: 0x00ffff,
    wireframe: true,
    transparent: true,
    opacity: 0.1,
  });
  const wireframe = new THREE.Mesh(wireframeGeometry, wireframeMaterial);
  scene.add(wireframe);

  // Add glow effect
  const glowGeometry = new THREE.SphereGeometry(1.05, 32, 32);
  const glowMaterial = new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(0x00ffff) },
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
  const glow = new THREE.Mesh(glowGeometry, glowMaterial);
  scene.add(glow);

  // Add background stars
  const starGeometry = new THREE.BufferGeometry();
  const starVertices = [];
  for (let i = 0; i < 2000; i++) {
    const x = (Math.random() - 0.5) * 20;
    const y = (Math.random() - 0.5) * 20;
    const z = (Math.random() - 0.5) * 20;
    starVertices.push(x, y, z);
  }
  starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starVertices, 3));
  const starMaterial = new THREE.PointsMaterial({ color: 0xffffff, size: 0.02 });
  const stars = new THREE.Points(starGeometry, starMaterial);
  scene.add(stars);

  // Create city markers
  const cityMarkers = [];
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();

  function updateCityMarkers() {
    // Remove old markers
    cityMarkers.forEach((marker) => {
      scene.remove(marker.mesh);
      if (marker.glow) scene.remove(marker.glow);
    });
    cityMarkers.length = 0;

    // Create new markers based on current metric
    cityData.forEach((city) => {
      // Validate coordinates
      if (!city.lat || !city.lng) return;

      const phi = (90 - city.lat) * (Math.PI / 180);
      const theta = (city.lng + 180) * (Math.PI / 180);

      const x = -Math.sin(phi) * Math.cos(theta);
      const z = Math.sin(phi) * Math.sin(theta);
      const y = Math.cos(phi);

      // Get metric value and normalize
      let value = Number(city[currentMetric]) || 0;
      let maxValue = Math.max(...cityData.map((c) => Number(c[currentMetric]) || 0));
      let normalizedValue = maxValue > 0 ? value / maxValue : 0;

      // Create simple, clean sphere marker
      const baseSize = 0.02;
      const sizeVariation = normalizedValue * 0.03;
      const sphereSize = baseSize + sizeVariation;

      const color = currentMetric === 'likes' ? 0xff0055 : 0x00ffff;

      // Main marker sphere
      const sphereGeometry = new THREE.SphereGeometry(sphereSize, 16, 16);
      const sphereMaterial = new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.9,
      });
      const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);

      // Position on globe surface
      const markerRadius = 1.02;
      sphere.position.set(x * markerRadius, y * markerRadius, z * markerRadius);

      // Add subtle glow
      const glowGeometry = new THREE.SphereGeometry(sphereSize * 1.8, 16, 16);
      const glowMaterial = new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.15,
      });
      const glow = new THREE.Mesh(glowGeometry, glowMaterial);
      glow.position.copy(sphere.position);

      sphere.userData = city;
      glow.userData = city;

      scene.add(sphere);
      scene.add(glow);

      cityMarkers.push({ mesh: sphere, label: sphere, glow, city });
    });
  }

  updateCityMarkers();

  // Filter button handlers
  filterSection.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      filterSection.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentMetric = btn.dataset.filter;
      updateCityMarkers();
    });
  });

  // Drag control variables
  let autoRotate = true;
  let targetRotationY = 0;
  let currentRotationY = 0;
  let isDragging = false;
  let previousMouseX = 0;
  let previousMouseY = 0;
  let cameraRotationX = 0;
  let targetCameraRotationX = 0;

  // Mouse interaction for tooltips
  function onMouseMove(event) {
    // Skip tooltip updates when dragging
    if (isDragging) {
      tooltip.style.display = 'none';
      return;
    }

    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);

    const intersects = raycaster.intersectObjects(cityMarkers.flatMap((m) => [m.mesh, m.glow].filter(Boolean)));

    if (intersects.length > 0) {
      const city = intersects[0].object.userData;
      hoveredCity = city;

      tooltip.style.display = 'block';
      tooltip.style.left = event.clientX + 15 + 'px';
      tooltip.style.top = event.clientY + 15 + 'px';
      tooltip.innerHTML = `
        <div class="tooltip-city">${city.city}, ${city.country}</div>
        <div class="tooltip-stat">Views: ${formatNumber(city.views)}</div>
        <div class="tooltip-stat">Likes: ${formatNumber(city.likes)}</div>
        <div class="tooltip-stat">Avg Time: ${city.avgTime}m</div>
      `;
    } else {
      hoveredCity = null;
      tooltip.style.display = 'none';
    }
  }

  container.addEventListener('mousemove', onMouseMove);

  // Drag event handlers
  function onMouseDown(event) {
    isDragging = true;
    autoRotate = false;
    previousMouseX = event.clientX;
    previousMouseY = event.clientY;
    renderer.domElement.style.cursor = 'grabbing';
  }

  function onMouseDrag(event) {
    if (!isDragging) return;

    const deltaX = event.clientX - previousMouseX;
    const deltaY = event.clientY - previousMouseY;

    // Natural drag movement
    targetRotationY -= deltaX * 0.005;
    targetCameraRotationX += deltaY * 0.005; // Positive for natural up/down

    // Clamp vertical rotation
    targetCameraRotationX = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, targetCameraRotationX));

    previousMouseX = event.clientX;
    previousMouseY = event.clientY;
  }

  function onMouseUp() {
    isDragging = false;
    autoRotate = true;
    renderer.domElement.style.cursor = 'grab';
  }

  container.addEventListener('mousedown', onMouseDown);
  container.addEventListener('mousemove', onMouseDrag);
  container.addEventListener('mouseup', onMouseUp);
  container.addEventListener('mouseleave', onMouseUp);

  // Animation loop
  function animate() {
    requestAnimationFrame(animate);

    if (autoRotate) {
      targetRotationY += 0.001;
    }

    // Smooth damping
    currentRotationY += (targetRotationY - currentRotationY) * 0.05;
    cameraRotationX += (targetCameraRotationX - cameraRotationX) * 0.05;

    // Update camera position for vertical rotation
    const distance = 3;
    camera.position.x = Math.sin(currentRotationY) * Math.cos(cameraRotationX) * distance;
    camera.position.y = Math.sin(cameraRotationX) * distance;
    camera.position.z = Math.cos(currentRotationY) * Math.cos(cameraRotationX) * distance;
    camera.lookAt(0, 0, 0);

    // Keep wireframe and glow aligned
    wireframe.rotation.y = currentRotationY;
    glow.rotation.y = currentRotationY;

    // City markers don't need rotation - they move with the camera view

    // Subtle star rotation
    stars.rotation.y += 0.0001;

    // Subtle pulse effect for markers
    const time = Date.now() * 0.001;
    cityMarkers.forEach((marker, i) => {
      const pulse = Math.sin(time * 2 + i * 0.5) * 0.15 + 0.85;
      marker.mesh.scale.set(pulse, pulse, pulse);

      if (marker.glow) {
        const glowPulse = Math.sin(time * 1.5 + i * 0.3) * 0.2 + 0.8;
        marker.glow.scale.set(glowPulse, glowPulse, glowPulse);
      }
    });

    renderer.render(scene, camera);
  }

  // Initial render
  renderer.render(scene, camera);

  // Start animation loop
  requestAnimationFrame(animate);

  // Handle window resize
  function onWindowResize() {
    const newWidth = container.clientWidth || window.innerWidth;
    const newHeight = container.clientHeight || window.innerHeight;
    camera.aspect = newWidth / newHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(newWidth, newHeight);
  }

  window.addEventListener('resize', onWindowResize);
}

function catToColour(cat = -999, accessible = true, type = "tropical") {
    const normalizeType = (t) => {
        if (!t) return "tropical";
        const s = String(t).toLowerCase();
        if (s.startsWith("sub")) return "subtropical";
        if (s.startsWith("extra")) return "extratropical";
        return "tropical";
    };
    const scaleName = currentScale === "default" ? (accessible ? "accessible" : "default") : currentScale;
    // use per-type map directly
    const map = getScaleMap(scaleName, normalizeType(type));
    return (map.get(cat) || "#C0C0C0");
}

const SCALE_STORAGE_KEY = "trackgen_custom_scales";
let customScales = Object.assign(
    Object.create(null),
    JSON.parse(localStorage.getItem(SCALE_STORAGE_KEY) || "{}")
);
let currentScale = "default";

function parseRawScale(rawText) {
    const entries = [];
    const lines = rawText.split(/\r?\n/);
    lines.forEach((line, index) => {
        const text = line.trim();
        if (!text || text.startsWith("//")) return;

        const match = text.match(/^#?([0-9a-f]{6})\s*=\s*(.+?)\s*\(([^()]*)\)\s*$/i);
        if (!match) {
            throw new Error(`Line ${index + 1}: expected HEX = category (wind range).`);
        }

        const range = match[3].trim();
        let threshold;
        let rangeMatch = range.match(/^below\s+(\d+(?:\.\d+)?)\s*kts?$/i);
        if (rangeMatch) {
            threshold = 0;
        } else {
            rangeMatch = range.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*kts?$/i);
            if (rangeMatch) {
                threshold = Number(rangeMatch[1]);
                if (Number(rangeMatch[2]) < threshold) {
                    throw new Error(`Line ${index + 1}: range end must not be below its start.`);
                }
            } else {
                rangeMatch = range.match(/^over\s+(\d+(?:\.\d+)?)\s*kts?$/i);
                if (rangeMatch) threshold = Number(rangeMatch[1]);
            }
        }

        if (!Number.isFinite(threshold)) {
            throw new Error(`Line ${index + 1}: unsupported wind range "${range}".`);
        }
        if (entries.length && threshold <= entries[entries.length - 1].cat) {
            throw new Error(`Line ${index + 1}: wind ranges must be in ascending order.`);
        }

        entries.push({
            cat: threshold,
            color: `#${match[1].toUpperCase()}`,
            type: "all",
            label: match[2].trim(),
            range
        });
    });

    if (!entries.length) throw new Error("Add at least one RAW scale entry.");
    return entries;
}

function formatRawScale(entries) {
    const sorted = entries.slice().sort((a, b) => Number(a.cat) - Number(b.cat));
    return sorted.map((entry, index) => {
        const threshold = Number(entry.cat);
        let range = entry.range;
        if (!range) {
            const nextThreshold = sorted[index + 1] ? Number(sorted[index + 1].cat) : null;
            if (index === 0 && threshold <= 0 && nextThreshold !== null) {
                range = `below ${Math.ceil(nextThreshold)}kts`;
            } else if (nextThreshold !== null) {
                range = `${threshold}-${Math.ceil(nextThreshold) - 1}kts`;
            } else {
                range = `over ${threshold}kts`;
            }
        }
        const label = entry.label || `Category ${threshold}`;
        return `${entry.color.replace(/^#/, "").toUpperCase()} = ${label} (${range})`;
    }).join("\n");
}

function getScaleList() {
    return ["default", "accessible", ...Object.keys(customScales)];
}

function getScaleDefinition(scaleName) {
    const stored = customScales[scaleName];
    if (Array.isArray(stored)) {
        return { base: "default", entries: stored, legacy: true };
    }
    return stored || { base: "default", entries: [], legacy: false };
}

// returns an object of three independent maps
function getScaleMaps(scaleName) {
    const cloneMap = (src) => new Map(Array.from(src.entries()));
    if (scaleName === "default") {
        const base = new Map([
            [-999, "#C0C0C0"],
            [-2, "#5EBAFF"],
            [-1, "#00FAF4"],
            [1, "#FFFFCC"],
            [2, "#FFE775"],
            [3, "#FFC140"],
            [4, "#FF8F20"],
            [5, "#FF6060"],
        ]);
        return {
            tropical: cloneMap(base),
            subtropical: cloneMap(base),
            extratropical: cloneMap(base),
        };
    }
    if (scaleName === "accessible") {
        const base = new Map([
            [-999, "#C0C0C0"],
            [-2, "#6ec1ea"],
            [-1, "#4dffff"],
            [1, "#ffffD9"],
            [2, "#ffd98c"],
            [3, "#ff9e59"],
            [4, "#ff738a"],
            [5, "#a188fc"],
        ]);
        return {
            tropical: cloneMap(base),
            subtropical: cloneMap(base),
            extratropical: cloneMap(base),
        };
    }
    const normalizeType = (t) => {
        if (!t) return "tropical";
        const s = String(t).toLowerCase();
        if (s.startsWith("sub")) return "subtropical";
        if (s.startsWith("extra")) return "extratropical";
        return "tropical";
    };
    const definition = getScaleDefinition(scaleName);
    const maps = getScaleMaps(definition.base === "accessible" ? "accessible" : "default");
    definition.entries.forEach(entry => {
        if (entry.type === "all") {
            Object.values(maps).forEach(map => map.set(Number(entry.cat), entry.color));
            return;
        }
        const t = normalizeType(entry.type);
        maps[t].set(Number(entry.cat), entry.color);
    });
    return maps;
}

// returns a single Map, optional type selects which map; default to tropical for legacy callers
function getScaleMap(scaleName, type) {
    const maps = getScaleMaps(scaleName);
    if (!type) return maps.tropical;
    const key = String(type).toLowerCase().startsWith("sub") ? "subtropical"
        : String(type).toLowerCase().startsWith("extra") ? "extratropical"
            : "tropical";
    return maps[key] || maps.tropical;
}

function getScaleThresholds(scaleName) {
    const thresholds = new Set(Array.from(SPEED_CATEGORY_MAP.keys()));
    if (scaleName && scaleName !== "default" && scaleName !== "accessible") {
        getScaleDefinition(scaleName).entries.forEach(entry => {
            const threshold = Number(entry.cat);
            if (Number.isFinite(threshold) && threshold >= 0) thresholds.add(threshold);
        });
    }
    return Array.from(thresholds).sort((a, b) => a - b);
}

function getScaleCategory(scaleName, threshold) {
    if (scaleName && scaleName !== "default" && scaleName !== "accessible") {
        const definition = getScaleDefinition(scaleName);
        if (definition.legacy) {
            const customEntry = definition.entries.find(entry =>
                Number(entry.cat) === threshold
            );
            if (customEntry) return threshold;
        }
    }
    return SPEED_CATEGORY_MAP.get(threshold) || 5;
}

function getScaleCategoryForSpeed(scaleName, speed) {
    if (scaleName && scaleName !== "default" && scaleName !== "accessible") {
        const definition = getScaleDefinition(scaleName);
        if (!definition.legacy) {
            const overrides = definition.entries
                .map(entry => Number(entry.cat))
                .filter(threshold => Number.isFinite(threshold) && threshold >= 0 && threshold <= speed)
                .sort((a, b) => b - a);
            if (overrides.length > 0) return overrides[0];
        }
    }

    const thresholds = Array.from(SPEED_CATEGORY_MAP.keys());
    for (const threshold of thresholds) {
        if (speed < threshold) return getScaleCategory(scaleName, threshold);
    }
    return 5;
}

function saveCustomScale(name, entries) {
    customScales[name] = entries;
    localStorage.setItem(SCALE_STORAGE_KEY, JSON.stringify(customScales));
}

function deleteCustomScale(name) {
    delete customScales[name];
    localStorage.setItem(SCALE_STORAGE_KEY, JSON.stringify(customScales));
}

function updateScaleSelector() {
    const selector = document.getElementById("scale-selector");
    selector.innerHTML = "";
    getScaleList().forEach(name => {
        const opt = document.createElement("option");
        opt.value = name;
        opt.textContent = name.charAt(0).toUpperCase() + name.slice(1);
        selector.appendChild(opt);
    });
    selector.value = currentScale;
    document.getElementById("export-raw-scale").disabled =
        currentScale === "default" || currentScale === "accessible";
    document.getElementById("delete-scale").style.display =
        (currentScale !== "default" && currentScale !== "accessible") ? "" : "none";
}

function createScaleEntryRow(entry, unit) {
    const row = document.createElement("div");
    row.className = "scale-entry-grid scale-entry-row";

    const threshold = document.createElement("input");
    threshold.type = "number";
    threshold.step = "any";
    threshold.className = "scale-cat";
    threshold.value = entry.cat === undefined ? "0" : entry.cat;
    threshold.dataset.knots = entry.cat === undefined ? "0" : entry.cat;
    if (unit === "mph") threshold.value = Math.round(Number(threshold.value) * 1.15078 * 100) / 100;
    if (unit === "kph") threshold.value = Math.round(Number(threshold.value) * 1.852 * 100) / 100;

    const label = document.createElement("input");
    label.type = "text";
    label.className = "scale-label";
    label.placeholder = "e.g. C1";
    label.value = entry.label || "";

    const range = document.createElement("input");
    range.type = "text";
    range.className = "scale-range";
    range.placeholder = "e.g. 65-80kts";
    range.value = entry.range || "";

    const color = document.createElement("input");
    color.type = "color";
    color.className = "scale-color";
    color.value = /^#[0-9a-f]{6}$/i.test(entry.color || "") ? entry.color : "#000000";

    const colorHex = document.createElement("input");
    colorHex.type = "text";
    colorHex.className = "scale-color-hex";
    colorHex.maxLength = 7;
    colorHex.value = color.value.toUpperCase();

    const colorEditor = document.createElement("div");
    colorEditor.className = "scale-color-editor";
    colorEditor.append(color, colorHex);

    const type = document.createElement("select");
    type.className = "scale-type";
    [
        ["all", "All storm types"],
        ["tropical", "Tropical"],
        ["subtropical", "Subtropical"],
        ["extratropical", "Extratropical"]
    ].forEach(([value, text]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text;
        type.appendChild(option);
    });
    type.value = entry.type || "tropical";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-scale-entry";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", "Remove scale entry");

    row.append(threshold, label, range, colorEditor, type, remove);
    return row;
}

function showScaleEditor(scaleName) {
    const entriesDiv = document.getElementById("scale-entries");
    const unit = document.getElementById("scale-speed-unit").value;

    const definition = getScaleDefinition(scaleName);
    entriesDiv.innerHTML = "";
    (definition.entries || []).forEach(entry => {
        entriesDiv.appendChild(createScaleEntryRow(entry, unit));
    });
    document.getElementById("scale-base").value =
        scaleName === "accessible" ? "accessible" : definition.base || "default";
    document.getElementById("scale-name").value =
        scaleName === "default" || scaleName === "accessible" ? "" : scaleName || "";
}

function renderRawScalePreview() {
    const text = document.getElementById("raw-scale-text").value;
    const body = document.getElementById("scale-preview");
    const status = document.getElementById("raw-scale-status");
    body.replaceChildren();

    if (!text.trim()) {
        status.textContent = "";
        return null;
    }

    try {
        const entries = parseRawScale(text);
        entries.forEach(entry => {
            const band = document.createElement("div");
            band.className = "scale-preview-band";
            band.setAttribute("role", "listitem");
            band.title = `${entry.label}: ${entry.range} — ${entry.color}`;
            const swatch = document.createElement("span");
            swatch.className = "scale-preview-swatch";
            swatch.style.backgroundColor = entry.color;
            const label = document.createElement("strong");
            label.textContent = entry.label;
            const range = document.createElement("span");
            range.textContent = entry.range;
            band.append(swatch, label, range);
            body.appendChild(band);
        });
        status.textContent = `${entries.length} color bands.`;
        return entries;
    } catch (error) {
        status.textContent = error.message;
        return null;
    }
}

document.addEventListener("DOMContentLoaded", () => {
    updateScaleSelector();
    showScaleEditor("");
    renderRawScalePreview();

    document.getElementById("scale-selector").addEventListener("change", e => {
        currentScale = e.target.value;
        updateScaleSelector();
        showScaleEditor(currentScale);
    });

    document.getElementById("scale-speed-unit").addEventListener("change", () => {
        const unit = document.getElementById("scale-speed-unit").value;
        document.querySelectorAll("#scale-entries .scale-cat").forEach(input => {
            let knots = parseFloat(input.dataset.knots);
            if (knots === -999) return;

            let displaySpeed = knots;
            if (unit === "mph") displaySpeed *= 1.15078;
            else if (unit === "kph") displaySpeed *= 1.852;

            input.value = Math.round(displaySpeed * 100) / 100;
        });
    });

    document.getElementById("delete-scale").addEventListener("click", () => {
        if (currentScale in customScales) {
            deleteCustomScale(currentScale);
            currentScale = "default";
            updateScaleSelector();
            showScaleEditor("");
        }
    });

    document.getElementById("add-scale-entry").addEventListener("click", () => {
        const entriesDiv = document.getElementById("scale-entries");
        entriesDiv.appendChild(createScaleEntryRow({}, document.getElementById("scale-speed-unit").value));
    });

    document.getElementById("scale-entries").addEventListener("input", e => {
        const target = e.target;
        if (target.classList.contains("scale-color")) {
            target.nextElementSibling.value = target.value;
        } else if (target.classList.contains("scale-color-hex")) {
            const hexValue = target.value;
            if (/^#[0-9a-f]{6}$/i.test(hexValue)) {
                target.previousElementSibling.value = hexValue;
            }
        } else if (target.classList.contains("scale-cat")) {
            const unit = document.getElementById("scale-speed-unit").value;
            let speed = parseFloat(target.value);
            if (unit === "mph") speed /= 1.15078;
            else if (unit === "kph") speed /= 1.852;
            target.dataset.knots = speed;
        }
    });

    document.getElementById("scale-entries").addEventListener("click", e => {
        if (e.target.classList.contains("remove-scale-entry")) {
            e.target.parentElement.remove();
        }
    });

    document.getElementById("save-scale").addEventListener("click", () => {
        const name = document.getElementById("scale-name").value.trim();
        if (!name || name === "default" || name === "accessible") {
            alert("Invalid scale name.");
            return;
        }

        const unit = document.getElementById("scale-speed-unit").value;

        const entries = Array.from(document.querySelectorAll("#scale-entries > div")).map(div => {
            const speedInput = div.querySelector(".scale-cat");
            let speed = Number(speedInput.value);

            // convert speed to knots before saving
            if (unit === "mph") speed /= 1.15078;
            else if (unit === "kph") speed /= 1.852;

            return {
                cat: speed,
                color: div.querySelector(".scale-color").value,
                type: div.querySelector(".scale-type").value,
                label: div.querySelector(".scale-label").value.trim(),
                range: div.querySelector(".scale-range").value.trim()
            };
        });

        if (!entries.length || entries.some(entry => !Number.isFinite(entry.cat) || entry.cat < 0)) {
            alert("Add at least one entry with a valid non-negative threshold.");
            return;
        }
        if (new Set(entries.map(entry => entry.cat)).size !== entries.length) {
            alert("Each threshold must be unique.");
            return;
        }
        saveCustomScale(name, {
            base: document.getElementById("scale-base").value === "accessible" ? "accessible" : "default",
            entries
        });
        currentScale = name;
        updateScaleSelector();
        showScaleEditor(name);
    });

    document.getElementById("raw-scale-text").addEventListener("input", renderRawScalePreview);

    document.getElementById("import-raw-scale").addEventListener("click", () => {
        const name = document.getElementById("raw-scale-name").value.trim();
        if (!name || name === "default" || name === "accessible") {
            document.getElementById("raw-scale-status").textContent = "Choose a name other than Default or Accessible.";
            return;
        }

        const entries = renderRawScalePreview();
        if (!entries) {
            if (!document.getElementById("raw-scale-text").value.trim()) {
                document.getElementById("raw-scale-status").textContent =
                    "Enter a RAW definition before importing.";
            }
            return;
        }
        if (name in customScales && name !== currentScale &&
            !confirm(`Replace the existing "${name}" scale?`)) return;

        saveCustomScale(name, { base: "default", entries });
        currentScale = name;
        updateScaleSelector();
        showScaleEditor(name);
        document.getElementById("raw-scale-status").textContent =
            `Imported ${entries.length} color bands as "${name}".`;
    });

    document.getElementById("export-raw-scale").addEventListener("click", () => {
        if (currentScale === "default" || currentScale === "accessible") return;
        const definition = getScaleDefinition(currentScale);
        const rawText = formatRawScale(definition.entries);
        document.getElementById("raw-scale-name").value = currentScale;
        document.getElementById("raw-scale-text").value = rawText;
        renderRawScalePreview();

        const fileName = `${currentScale.replace(/[^a-z0-9-_]+/gi, "-")}.raw.txt`;
        const url = URL.createObjectURL(new Blob([rawText], { type: "text/plain;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(url);
        document.getElementById("raw-scale-status").textContent = `Exported "${currentScale}" as ${fileName}.`;
    });

    const customBoundsCheckbox = document.getElementById("enable-custom-bounds");
    const customBoundsInputs = document.getElementById("custom-bounds-inputs");
    if (customBoundsCheckbox && customBoundsInputs) {
        customBoundsInputs.classList.toggle("show", customBoundsCheckbox.checked);
        customBoundsCheckbox.addEventListener("change", (e) => {
            customBoundsInputs.classList.toggle("show", e.target.checked);
        });
    }
});

class MapManager {
    constructor() {
        this.config = {
            mapUrls: {
                "xlarge": "static/media/bg16383.webp",
                "large-nxtgen": "static/media/bg21600-nxtgen.jpg",
                "large": "static/media/bg12000.jpg",
                "blkmar": "static/media/bg13500-blkmar.jpg",
                "normal": "static/media/bg8192.png",
            },
            selectors: {
                mapIndicator: "#map-indicator",
                loader: "#map-indicator .loader",
                statusIcon: "#map-indicator ion-icon",
                buttons: ".generate",
                mapSelector: "#map-selector",
                closeButton: "#close",
                output: "#output",
                mainLoader: "#loader",
                imageContainer: "#image-container"
            },
            states: {
                success: "#70c542"
            }
        };

        this.state = {
            loaded: false,
            loading: false,
            currentMap: null,
            mapCache: new Map(),
            domElements: {},
            loadCallbacks: [],
            offscreenCanvasSupported: typeof OffscreenCanvas !== 'undefined'
        };

        this.cacheElements();

        this.blueMarble = new Image();
        this.blueMarble.crossOrigin = "anonymous";

        this.customMapURLs = new Set();

        if (this.state.offscreenCanvasSupported) {
            this.canvas = new OffscreenCanvas(1, 1);
            
            this.tempCanvas = document.createElement("canvas");
            this.tempCtx = this.tempCanvas.getContext("2d");
        } else {
            this.canvas = document.createElement("canvas");
            this.tempCanvas = null; 
        }

        this.handleMapChange = this.handleMapChange.bind(this);
        this.handleButtonClick = this.handleButtonClick.bind(this);
        this.handleMapLoad = this.handleMapLoad.bind(this);
        this.handleMapError = this.handleMapError.bind(this);
        this.handleCloseButton = this.handleCloseButton.bind(this);

        this.init();
        this.showMapIndicator();
    }

    cacheElements() {
        const selectors = this.config.selectors;
        const elements = this.state.domElements;

        for (const [key, selector] of Object.entries(selectors)) {
            if (selector.startsWith('#')) {
                elements[key] = document.getElementById(selector.slice(1));
            } else {
                elements[key] = document.querySelectorAll(selector);
            }
        }
    }

    init() {
        this.setupEventListeners();
    }

    setupEventListeners() {
        const elements = this.state.domElements;

        elements.mapSelector.addEventListener('change', this.handleMapChange);

        elements.buttons.forEach(button => {
            button.addEventListener("click", () => {
                this.handleButtonClick(button.dataset.size);
            });
        });

        this.blueMarble.addEventListener('load', this.handleMapLoad);
        this.blueMarble.addEventListener('error', this.handleMapError);

        elements.closeButton.addEventListener("click", this.handleCloseButton);

        const customUpload = document.getElementById('custom-map-upload');
        if (customUpload) {
            customUpload.addEventListener('change', (e) => this.handleCustomMapUpload(e));
        }
    }

    handleCloseButton() {
        this.state.domElements.imageContainer.classList.add("hidden");
        if (mapManager) {
            mapManager.hideLoader();
            mapManager.state.loading = false;
        }
        const acePanel = document.getElementById("ace-results");
        if (acePanel) acePanel.classList.add("hidden-2");
    }

    handleCustomMapUpload(event) {
        const file = event.target.files[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            alert('Please upload a valid image file.');
            event.target.value = '';
            return;
        }

        this.clearCustomMaps();

        const objectURL = URL.createObjectURL(file);
        this.customMapURLs.add(objectURL);

        const option = new Option(file.name, objectURL);
        this.state.domElements.mapSelector.add(option);
        this.state.domElements.mapSelector.value = objectURL;

        this.config.mapUrls[objectURL] = objectURL;
        this.loadMap(objectURL);
    }

    clearCustomMaps() {
        Array.from(this.state.domElements.mapSelector.options)
            .filter(opt => this.customMapURLs.has(opt.value))
            .forEach(opt => opt.remove());

        this.customMapURLs.forEach(url => URL.revokeObjectURL(url));
        this.customMapURLs.clear();
    }

    showMapIndicator() {
        const mapIndicator = document.querySelector(this.config.selectors.mapIndicator);
        if (mapIndicator) {
            mapIndicator.style.display = "flex";
        }
    }

    handleMapChange() {
        const size = this.state.domElements.buttons[0].dataset.size;
        this.loadMap(size);
    }

    handleButtonClick(size) {
        this.loadMap(size);
        this.showLoader();
        this.updateStatus('loading');
    }

    handleMapLoad() {
        this.state.loaded = true;
        this.state.loading = false;
        this.hideLoader();
        this.updateStatus('success');

        this.state.loadCallbacks.forEach(callback => callback());
        this.state.loadCallbacks = [];

        Array.from(this.state.domElements.mapSelector.options)
            .filter(opt => opt.value.startsWith('blob:') && !this.customMapURLs.has(opt.value))
            .forEach(opt => opt.remove());
    }

    handleMapError(error) {
        this.state.loading = false;
        console.error('Yikes. Something went wrong.', error);
        this.hideLoader();
        this.updateStatus('error');
    }

    loadMap(size) {
        const mapUrl = this.getMapUrl(size);

        if (mapUrl !== this.state.currentMap) {
            this.state.loaded = false;
            this.state.loading = true;
            this.state.currentMap = mapUrl;

            if (this.state.mapCache.has(mapUrl)) {
                this.blueMarble = this.state.mapCache.get(mapUrl);
                this.state.loaded = true;
                this.state.loading = false;
                this.hideLoader();
                this.updateStatus('success');
            } else {
                this.showLoader();
                this.blueMarble.src = mapUrl;
                this.state.mapCache.set(mapUrl, this.blueMarble);
            }
        }
    }

    getMapUrl(size) {
        const { selectedIndex, options } = this.state.domElements.mapSelector;
        const mapType = options[selectedIndex].value;
        return this.config.mapUrls[mapType] || this.config.mapUrls[size];
    }

    showLoader() {
        if (this.state.domElements.loader) {
            this.state.domElements.loader.style.display = "block";
        }

        const mapIndicator = document.querySelector(this.config.selectors.mapIndicator);
        if (mapIndicator) {
            const loader = mapIndicator.querySelector('.loader');
            if (loader) {
                loader.style.display = "block";
            }
        }
    }

    hideLoader() {
        if (this.state.domElements.loader) {
            this.state.domElements.loader.style.display = "none";
        }

        const mapIndicator = document.querySelector(this.config.selectors.mapIndicator);
        if (mapIndicator) {
            const loader = mapIndicator.querySelector('.loader');
            if (loader) {
                loader.style.display = "none";
            }
        }
    }

    updateStatus(status) {
        const statusIcon = document.querySelector(this.config.selectors.statusIcon);
        if (statusIcon) {
            if (status === 'loading') {
                statusIcon.style.color = "#f1c40f";
                if (statusIcon.getAttribute("name") !== "map-outline") {
                    statusIcon.setAttribute("name", "map-outline");
                }
            } else if (status === 'success') {
                statusIcon.style.color = this.config.states.success;
                if (statusIcon.getAttribute("name") !== "map-outline") {
                    statusIcon.setAttribute("name", "map-outline");
                }
            } else {
                statusIcon.style.color = "red";
                statusIcon.setAttribute("name", "alert-circle-outline");
            }
        }
    }

    onMapLoad() {
        return new Promise((resolve) => {
            if (this.state.loaded) {
                resolve();
            } else {
                this.state.loadCallbacks.push(resolve);
            }
        });
    }

    getContext() {
        return this.canvas.getContext("2d");
    }

    transferToImageBitmap() {
        if (this.state.offscreenCanvasSupported) {
            return this.canvas.transferToImageBitmap();
        }
        return null;
    }

    toDataURL() {
        if (this.state.offscreenCanvasSupported) {
            if (this.tempCanvas.width !== this.canvas.width || 
                this.tempCanvas.height !== this.canvas.height) {
                
                this.tempCanvas.width = this.canvas.width;
                this.tempCanvas.height = this.canvas.height;
                
            } else {
                this.tempCtx.clearRect(0, 0, this.tempCanvas.width, this.tempCanvas.height);
            }

            const bitmap = this.transferToImageBitmap();
            
            this.tempCtx.drawImage(bitmap, 0, 0);
            
            bitmap.close(); 

            return this.tempCanvas.toDataURL();
        } else {
            return this.canvas.toDataURL();
        }
    }
}

const mapManager = new MapManager();

function normalizeLongitude(lng) {
    return ((lng + 180) % 360 + 360) % 360 - 180;
}

// utilities: convert lat/lon strings (ex.: "12.3N") to signed decimal degrees
function coordToDecimal(coord) {
    if (!coord || typeof coord !== 'string') return NaN;
    const s = coord.trim();
    if (!s.length) return NaN;
    const last = s.slice(-1).toUpperCase();
    const hasDir = ['N', 'S', 'E', 'W'].includes(last);
    let val = parseFloat(hasDir ? s.slice(0, -1) : s);
    if (isNaN(val)) return NaN;
    if (hasDir) {
        if (last === 'S' || last === 'W') val = -Math.abs(val);
    }
    return val;
}

// haversine formula: distance in kilometers between two lat/lon points
const R_EARTH = 6371.0;
const DEG_TO_RAD = Math.PI / 180;

function haversineKm(lat1, lon1, lat2, lon2) {
    const dLat = (lat2 - lat1) * DEG_TO_RAD;
    const dLon = (lon2 - lon1) * DEG_TO_RAD;
    const a = Math.sin(dLat * 0.5) ** 2 +
        Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) *
        Math.sin(dLon * 0.5) ** 2;
    return R_EARTH * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ACE + track length calculator
function computeACEByStorm(points) {
    const groups = points.reduce((acc, p) => {
        const k = p.name || "Unnamed";
        (acc[k] ??= []).push(p);
        return acc;
    }, {});
    const storms = [];
    let totalRaw = 0;
    let totalLengthKm = 0;

    Object.entries(groups).forEach(([name, arr]) => {
        let sum = 0, pts = 0, tsPts = 0;
        // for length calc we parse coords to decimals and compute distances between consecutive valid points
        let lengthKm = 0;
        let prevLat = NaN, prevLon = NaN;

        arr.forEach(p => {
            const v = Number(p.speed);
            if (!Number.isFinite(v)) return;
            pts++;

            // only include tropical/subtropical points with wind >= 34kt
            const pointType = getPointType(p);
            if ((pointType === 'tropical' || pointType === 'subtropical') && v >= 34) {
                const v5 = Math.round(v / 5) * 5; // NOAA convention
                sum += v5 * v5;
                tsPts++;
            }

            // length: parse coordinates and compute distance from previous point
            const lat = coordToDecimal(p.latitude);
            const lon = coordToDecimal(p.longitude);
            if (Number.isFinite(lat) && Number.isFinite(lon)) {
                if (Number.isFinite(prevLat) && Number.isFinite(prevLon)) {
                    lengthKm += haversineKm(prevLat, prevLon, lat, lon);
                }
                prevLat = lat;
                prevLon = lon;
            } else {
                // if coordinate invalid, reset prev to avoid incorrect jump
                prevLat = NaN;
                prevLon = NaN;
            }
        });

        const rawAce = sum / 10000;
        const ace = +rawAce.toFixed(4);
        const lengthNm = +(lengthKm / 1.852).toFixed(2);

        storms.push({
            name,
            ace,
            points: pts,
            tsPoints: tsPts,
            lengthKm: +lengthKm.toFixed(2),
            lengthNm
        });
        totalRaw += rawAce;
        totalLengthKm += lengthKm;
    });

    return { totalAce: +totalRaw.toFixed(4), totalLengthKm: +totalLengthKm.toFixed(2), totalLengthNm: +(totalLengthKm / 1.852).toFixed(2), storms };
}

function sortStormsByNumber(storms) {
    return [...storms].sort((a, b) => {
        const numA = parseInt(a.name.match(/\d+/)?.[0] || '9999');
        const numB = parseInt(b.name.match(/\d+/)?.[0] || '9999');

        if (!isNaN(numA) && !isNaN(numB)) {
            return numA - numB;
        }

        return a.name.localeCompare(b.name);
    });
}

function sortStormsByACE(storms) {
    return [...storms].sort((a, b) => b.ace - a.ace);
}

function renderACEResults(ace, sortByNumber = true) {
    const container = document.getElementById("ace-results");
    if (!container) return;

    const showLengthPref = JSON.parse(localStorage.getItem("ace_show_length") || "false");

    const sortedStorms = sortByNumber ? sortStormsByNumber(ace.storms) : sortStormsByACE(ace.storms);
    const sortIcon = sortByNumber ? '🔢' : '📊';
    const sortLabel = sortByNumber ? 'by number' : 'by ACE';
    const nextSort = sortByNumber ? 'ACE' : 'number';

    container.classList.remove("hidden-2");
    container.innerHTML = `
        <h3 class="ace-header">
            <span class="ace-title">ACE</span>
            <div class="ace-controls">
                <label>
                    <input type="checkbox" id="ace-show-length" ${showLengthPref ? "checked" : ""} /> <span style="margin-left:.25rem">Show length</span>
                </label>
                <button id="ace-sort-toggle" class="ace-sort-toggle" title="Sort by ${nextSort}">
                    ${sortIcon} ${sortLabel}
                </button>
            </div>
        </h3>

        <div class="ace-total">Total ACE: ${ace.totalAce}</div>
        ${showLengthPref ? `<div class="ace-total-length">Total length: ${ace.totalLengthKm} km (${ace.totalLengthNm} nm)</div>` : ''}
        <ul class="ace-list">
            ${sortedStorms.map(s => `
                <li class="ace-storm-item">
                    <div>
                        <strong>${s.name || "Unnamed"}</strong>
                        <span style="margin-left:.5rem;">${s.ace}</span>
                        <span style="opacity:.75; margin-left:.5rem;">(pts: ${s.tsPoints}/${s.points})</span>
                    </div>
                    ${showLengthPref ? `<div class="ace-storm-length">Length: ${s.lengthKm} km (${s.lengthNm} nm)</div>` : ''}
                </li>
            `).join("")}
        </ul>
    `;

    // sort toggle handler
    const sortToggle = document.getElementById("ace-sort-toggle");
    if (sortToggle) {
        sortToggle.addEventListener("click", () => {
            renderACEResults(ace, !sortByNumber);
        });
    }

    // length toggle handler
    const lengthToggle = document.getElementById("ace-show-length");
    if (lengthToggle) {
        lengthToggle.addEventListener("change", (e) => {
            localStorage.setItem("ace_show_length", JSON.stringify(e.target.checked));
            renderACEResults(ace, sortByNumber);
        });
    }
}

// determine point type (tropical/subtropical/extratropical) from available fields
const TYPE_MAPPING = {
    ss: "subtropical", sd: "subtropical", st: "subtropical", sub: "subtropical",
    ex: "extratropical", et: "extratropical", lo: "extratropical", wv: "extratropical",
    db: "extratropical", ds: "extratropical", md: "extratropical", in: "extratropical",
    extra: "extratropical"
};

function getPointType(point) {
    const raw = (point.type || point.stage || "").trim().toLowerCase();
    if (!raw) return "tropical";

    // check direct map
    if (TYPE_MAPPING[raw]) return TYPE_MAPPING[raw];

    // check prefixes
    if (raw.startsWith("sub")) return "subtropical";
    if (raw.startsWith("extra")) return "extratropical";

    return "tropical";
}

function isOffSynopticObservationTime(point) {
    const time = String(point.time || "").trim();
    const match = time.match(/^(\d{2}):?(\d{2})(?::\d{2})?$/);
    if (!match) return false;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return false;

    return ![0, 6, 12, 18].includes(hour) || minute !== 0;
}

function createMap(data, accessible) {
    const ignoreOffSynoptic = document.getElementById("ignore-off-synoptic")?.checked;
    const mapData = ignoreOffSynoptic ? data.filter(point => !isOffSynopticObservationTime(point)) : data;
    if (!mapData.length) {
        alert("No points remain after filtering out off-synoptic observation times.");
        return;
    }

    const elements = mapManager.state.domElements;
    const output = elements.output;
    const loader = elements.mainLoader;
    const closeButton = elements.closeButton;
    const imageContainer = elements.imageContainer;
    const smallerDotsCheckbox = document.getElementById("smaller-dots");

    // size multipliers
    const dotSizeInput = document.getElementById("dot-size-mult");
    const dotSizeNumber = document.getElementById("dot-size-mult-num");
    const lineSizeInput = document.getElementById("line-size-mult");
    const lineSizeNumber = document.getElementById("line-size-mult-num");

    // keep UI synced
    if (dotSizeInput && dotSizeNumber) {
        dotSizeInput.addEventListener('input', () => dotSizeNumber.value = dotSizeInput.value);
        dotSizeNumber.addEventListener('input', () => dotSizeInput.value = dotSizeNumber.value);
    }
    if (lineSizeInput && lineSizeNumber) {
        lineSizeInput.addEventListener('input', () => lineSizeNumber.value = lineSizeInput.value);
        lineSizeNumber.addEventListener('input', () => lineSizeInput.value = lineSizeNumber.value);
    }

    const useCustomBounds = document.getElementById("enable-custom-bounds")?.checked;

    const computeAceCheckbox = document.getElementById("compute-ace");
    const shouldComputeAce = computeAceCheckbox ? computeAceCheckbox.checked : true;
    const acePanel = document.getElementById("ace-results");
    // always hide the ACE panel while generating; if ACE is disabled keep it hidden afterwards
    if (acePanel) acePanel.classList.add("hidden-2");

    closeButton.classList.remove("hidden");
    output.classList.add("hidden");
    loader.classList.remove("hidden");
    imageContainer.classList.remove("hidden");

    mapManager.showLoader();
    mapManager.updateStatus('loading');

    const canvas = mapManager.canvas;
    const ctx = mapManager.getContext();

    const shapeDrawers = {
        triangle: (ctx, x, y, dotSize) => {
            const side = dotSize * Math.sqrt(3);
            const bis = side * (Math.sqrt(3) / 2);
            ctx.moveTo(x, y - (2 * bis) / 3);
            ctx.lineTo(x - side / 2, y + bis / 3);
            ctx.lineTo(x + side / 2, y + bis / 3);
            ctx.closePath();
        },
        square: (ctx, x, y, dotSize) => {
            const size = dotSize / Math.sqrt(2);
            ctx.rect(x - size, y - size, 2 * size, 2 * size);
        },
        circle: (ctx, x, y, dotSize) => {
            ctx.arc(x, y, dotSize, 0, 2 * Math.PI);
        }
    };

    mapManager.onMapLoad()
        .then(() => {
            const FULL_WIDTH = mapManager.blueMarble.width;
            const FULL_HEIGHT = mapManager.blueMarble.height;

            const dotSizeFactor = smallerDotsCheckbox.checked ? 2.35 / Math.PI : 1;
            const lineSizeFactor = smallerDotsCheckbox.checked ? 1.5 / Math.PI : 1;

            // apply user multipliers if present
            const dotMultiplier = parseFloat(dotSizeInput?.value) || parseFloat(dotSizeNumber?.value) || 1;
            const lineMultiplier = parseFloat(lineSizeInput?.value) || parseFloat(lineSizeNumber?.value) || 1;

            const DOT_SIZE = (0.29890625 / 360) * FULL_WIDTH * dotSizeFactor * dotMultiplier;
            const LINE_SIZE = (0.09 / 360) * FULL_WIDTH * lineSizeFactor * lineMultiplier;

            let minLat = Infinity, maxLat = -Infinity;
            let minRawLng = Infinity, maxRawLng = -Infinity;
            let easternmostLng = -Infinity, westernmostLng = Infinity;

            const processedData = mapData.map((point) => {
                const tmpLat = Number(point.latitude.slice(0, -1));
                const tmpLong = Number(point.longitude.slice(0, -1));
                const normLong = normalizeLongitude(tmpLong * (point.longitude.endsWith("E") ? 1 : -1));
                let lat = FULL_HEIGHT / 2 - ((tmpLat % 90) * (point.latitude.endsWith("S") ? -1 : 1) * FULL_HEIGHT) / 180;
                let lng = (normLong + 180) / 360 * FULL_WIDTH;

                if (Math.floor(tmpLat / 90) % 2 === 1) lat -= FULL_HEIGHT / 2;

                minLat = Math.min(minLat, lat);
                maxLat = Math.max(maxLat, lat);
                minRawLng = Math.min(minRawLng, normLong);
                maxRawLng = Math.max(maxRawLng, normLong);

                return { ...point, latitude: lat, longitude: lng, rawLongitude: normLong };
            });

            const lngSpan = maxRawLng - minRawLng;
            const crossesIDL = lngSpan > 180;

            processedData.forEach(p => {
                let lng = p.rawLongitude;
                if (crossesIDL && lng < 0) lng += 360;
                easternmostLng = Math.max(easternmostLng, lng);
                westernmostLng = Math.min(westernmostLng, lng);
            });

            if (crossesIDL && westernmostLng > easternmostLng) {
                westernmostLng -= 360; // adjust back if westernmost was shifted
            }

            let left, right, top, bottom;

            if (useCustomBounds) {
                let minLatInput = parseFloat(document.getElementById("min-lat").value);
                let maxLatInput = parseFloat(document.getElementById("max-lat").value);
                let minLngInput = parseFloat(document.getElementById("min-lng").value);
                let maxLngInput = parseFloat(document.getElementById("max-lng").value);

                const validNumbers = ![minLatInput, maxLatInput, minLngInput, maxLngInput].some(v => Number.isNaN(v));
                if (validNumbers) {
                    // normalize and clamp latitudes to [-90,90]
                    minLatInput = Object.is(minLatInput, -0) ? 0 : minLatInput;
                    maxLatInput = Object.is(maxLatInput, -0) ? 0 : maxLatInput;
                    minLatInput = Math.max(-90, Math.min(90, minLatInput));
                    maxLatInput = Math.max(-90, Math.min(90, maxLatInput));

                    minLngInput = Object.is(minLngInput, -0) ? 0 : minLngInput;
                    maxLngInput = Object.is(maxLngInput, -0) ? 0 : maxLngInput;
                    // let longitudes wrap around and clamp to [-180,180]
                    minLngInput = Math.max(-180, Math.min(180, minLngInput));
                    maxLngInput = Math.max(-180, Math.min(180, maxLngInput));

                    // ensure min <= max for latitudes
                    if (minLatInput > maxLatInput) {
                        const tmp = minLatInput;
                        minLatInput = maxLatInput;
                        maxLatInput = tmp;
                    }

                    // calc top/bottom in pixel space
                    top = FULL_HEIGHT / 2 - (maxLatInput * FULL_HEIGHT / 180);
                    bottom = FULL_HEIGHT / 2 - (minLatInput * FULL_HEIGHT / 180);

                    // IDL checks
                    const lonToX = (lng) => (lng + 180) / 360 * FULL_WIDTH;
                    if (minLngInput <= maxLngInput) {
                        left = lonToX(minLngInput);
                        right = lonToX(maxLngInput);
                    } else {
                        left = lonToX(minLngInput);
                        right = lonToX(maxLngInput) + FULL_WIDTH;
                    }

                    const proposedWidth = right - left;
                    const proposedHeight = bottom - top;
                    const MAX_WIDTH = FULL_WIDTH * 2;
                    const MAX_HEIGHT = FULL_HEIGHT;

                    if (!(proposedWidth > 0 && proposedHeight > 0 && proposedWidth <= MAX_WIDTH && proposedHeight <= MAX_HEIGHT)) {
                        console.warn("Custom bounds invalid or out of range; falling back to auto-crop.", {
                            minLatInput, maxLatInput, minLngInput, maxLngInput,
                            proposedWidth, proposedHeight, MAX_WIDTH, MAX_HEIGHT
                        });
                        left = undefined;
                    } else {
                        left = Math.max(0, left);
                        right = Math.min(FULL_WIDTH * 2, right);
                        top = Math.max(-FULL_HEIGHT, top);
                        bottom = Math.min(FULL_HEIGHT * 2, bottom);
                    }
                }
            }

            if (left === undefined) { // fallback to auto-cropping if custom bounds are not set or invalid
                const centerLng = normalizeLongitude((easternmostLng + westernmostLng) / 2);
                const centerX = (centerLng + 180) / 360 * FULL_WIDTH;

                const halfLngDist = Math.max(
                    Math.abs(normalizeLongitude(easternmostLng - centerLng)),
                    Math.abs(normalizeLongitude(westernmostLng - centerLng))
                ) * FULL_WIDTH / 360;
                const paddingLng = (FULL_WIDTH * 5) / 360;
                left = centerX - halfLngDist - paddingLng;
                right = centerX + halfLngDist + paddingLng;

                top = minLat - (FULL_HEIGHT * 5) / 180;
                bottom = maxLat + (FULL_HEIGHT * 5) / 180;

                let width = right - left;
                let height = bottom - top;

                const minWidth = (FULL_HEIGHT * 45) / 180;
                if (width < minWidth) {
                    const padding = (minWidth - width) / 2;
                    left -= padding;
                    right += padding;
                    width = right - left;
                }

                if (width < height) {
                    const padding = (height - width) / 2;
                    left -= padding;
                    right += padding;
                    width = right - left;
                }

                if (height < width / 1.618033988749894) {
                    const padding = (width / 1.618033988749894 - height) / 2;
                    top -= padding;
                    bottom += padding;
                    height = bottom - top;
                }
            }

            let width = Math.floor(right - left);
            let height = Math.floor(bottom - top);
            width = Math.max(1, Math.min(width, FULL_WIDTH * 2));
            height = Math.max(1, Math.min(height, FULL_HEIGHT));

            canvas.width = width;
            canvas.height = height;

            const drawMapTiles = () => {
                const mapWidth = FULL_WIDTH;
                let mapStartX = Math.floor(left / mapWidth) * mapWidth;
                while (mapStartX > left - mapWidth) mapStartX -= mapWidth;

                for (let offsetX = mapStartX; offsetX < right + mapWidth; offsetX += mapWidth) {
                    const srcX = (offsetX % mapWidth + mapWidth) % mapWidth;
                    const destX = offsetX - left;
                    const drawWidth = Math.min(mapWidth - srcX, right - offsetX);
                    if (drawWidth > 0 && destX < width) {
                        ctx.drawImage(
                            mapManager.blueMarble,
                            srcX, top,
                            drawWidth, height,
                            destX, 0,
                            drawWidth, height
                        );
                    }
                }
            };

            const adjustedData = processedData.map(p => ({
                ...p,
                latitude: p.latitude - top,
                longitude: p.longitude - left
            }));

            const namedTracks = adjustedData.reduce((acc, point) => {
                (acc[point.name] ??= []).push(point);
                return acc;
            }, {});

            const pointGroups = adjustedData.reduce((map, point) => {
                const key = `${catToColour(point.category, accessible, getPointType(point))}|${point.shape}`;
                if (!map.has(key)) {
                    map.set(key, []);
                }
                map.get(key).push(point);
                return map;
            }, new Map());

            const drawTracks = () => {
                ctx.lineWidth = LINE_SIZE;
                ctx.strokeStyle = "white";
                ctx.lineCap = "round";
                ctx.lineJoin = "round";

                ctx.beginPath();

                Object.values(namedTracks).forEach(track => {
                    if (track.length < 2) return;

                    for (let i = 1; i < track.length; i++) {
                        const prevPoint = track[i - 1];
                        const point = track[i];

                        let currY = point.latitude;
                        let rawDx = normalizeLongitude(point.rawLongitude - prevPoint.rawLongitude);

                        if (Math.abs(rawDx) > 180) {
                            rawDx = rawDx > 0 ? rawDx - 360 : rawDx + 360;
                        }

                        // calculate where the line should go visually relative to the previous point
                        const targetX = prevPoint.longitude + (rawDx * FULL_WIDTH / 360);

                        ctx.moveTo(prevPoint.longitude, prevPoint.latitude);
                        ctx.lineTo(targetX, currY);

                        if (crossesIDL) {
                            // if the line goes off the left edge, draw a copy on the right side
                            if (targetX < 0) {
                                ctx.moveTo(prevPoint.longitude + FULL_WIDTH, prevPoint.latitude);
                                ctx.lineTo(targetX + FULL_WIDTH, currY);
                            }
                            // if the line goes off the right edge, draw a copy on the left side
                            else if (targetX > width) {
                                ctx.moveTo(prevPoint.longitude - FULL_WIDTH, prevPoint.latitude);
                                ctx.lineTo(targetX - FULL_WIDTH, currY);
                            }
                        }
                    }
                });

                ctx.stroke();
            };

            const drawPoints = () => {
                pointGroups.forEach((points, key) => {
                    const [color, shape] = key.split('|');
                    ctx.fillStyle = color;
                    ctx.beginPath();

                    const isCircle = !shapeDrawers[shape] || shape === 'circle';

                    // for circles
                    if (isCircle) {
                        points.forEach(({ longitude: x, latitude: y }) => {
                            const addCircle = (cx) => {
                                ctx.moveTo(cx + DOT_SIZE, y);
                                ctx.arc(cx, y, DOT_SIZE, 0, 2 * Math.PI);
                            };

                            addCircle(x);
                            if (crossesIDL) {
                                if (x - FULL_WIDTH >= 0) addCircle(x - FULL_WIDTH);
                                if (x + FULL_WIDTH < width) addCircle(x + FULL_WIDTH);
                            }
                        });
                    } else {
                        // for triangles/squares
                        const drawFunc = shapeDrawers[shape];
                        points.forEach(({ longitude: x, latitude: y }) => {
                            const addShape = (cx) => drawFunc(ctx, cx, y, DOT_SIZE);
                            addShape(x);
                            if (crossesIDL) {
                                if (x - FULL_WIDTH >= 0) addShape(x - FULL_WIDTH);
                                if (x + FULL_WIDTH < width) addShape(x + FULL_WIDTH);
                            }
                        });
                    }

                    ctx.fill();
                });
            };

            drawMapTiles();
            drawTracks();
            drawPoints();

            output.src = mapManager.toDataURL();
            loader.classList.add("hidden");
            output.classList.remove("hidden");

            try {
                // only compute and render ACE + length if user requested it
                if (shouldComputeAce) {
                    const ace = computeACEByStorm(mapData);
                    renderACEResults(ace);
                } else {
                    if (acePanel) acePanel.classList.add("hidden-2");
                }
            } catch (e) {
                console.warn("ACE calculation failed:", e);
            }

            // if map generation is successful, hide the loader icon
            mapManager.hideLoader();
            mapManager.updateStatus('success');
            mapManager.state.loading = false;
        })
        .catch((error) => {
            console.error("Error generating map:", error);
            loader.classList.add("hidden");

            mapManager.hideLoader();
            mapManager.updateStatus('error');
            mapManager.state.loading = false;

            const acePanel = document.getElementById("ace-results");
            if (acePanel) acePanel.classList.add("hidden-2");
        });
}
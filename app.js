/* ==========================================================
   Photo ID Template Generator — Core Logic
   ==========================================================
   Renders print-ready canvases at 300 DPI for ID photo layouts.
   Includes interactive crop/zoom/drag for precise framing.
   ========================================================== */

(function () {
    'use strict';

    // ---- Constants ----
    const DPI = 300;
    const IN = DPI;                       // 1 inch = 300 px at 300 DPI
    const MM = DPI / 25.4;               // 1 mm in px at 300 DPI

    // Paper sizes in pixels at 300 DPI
    const PAPERS = {
        '4r':     { w: 4 * IN, h: 6 * IN, label: '4R (4×6 in)' },
        'a4':     { w: Math.round(210 * MM), h: Math.round(297 * MM), label: 'A4' },
        'letter': { w: Math.round(8.5 * IN), h: 11 * IN, label: 'Letter' }
    };

    // ID photo sizes (width × height in px at 300 DPI)
    const SIZES = {
        '1x1':     { w: 1 * IN,               h: 1 * IN,                label: '1×1',           nameBelow: false },
        '2x2':     { w: 2 * IN,               h: 2 * IN,                label: '2×2',           nameBelow: false },
        'passport':{ w: Math.round(35 * MM),   h: Math.round(45 * MM),  label: 'Passport',      nameBelow: false },
        '2x2name': { w: 2 * IN,               h: 2 * IN,                label: '2×2 + Name',    nameBelow: true  },
        '1x1name': { w: 1 * IN,               h: 1 * IN,                label: '1×1 + Name',    nameBelow: true  }
    };

    const NAME_STRIP_HEIGHT = Math.round(0.35 * IN);
    const CELL_GAP = Math.round(0.12 * IN);
    const PAGE_MARGIN = Math.round(0.25 * IN);
    const BORDER_WIDTH = 2;
    const LABEL_FONT_SIZE = Math.round(0.14 * IN);
    const LABEL_MARGIN = Math.round(0.2 * IN);

    // ---- DOM References ----
    const dropZone       = document.getElementById('drop-zone');
    const fileInput      = document.getElementById('file-input');
    const cropEditor     = document.getElementById('crop-editor');
    const cropViewport   = document.getElementById('crop-viewport');
    const cropImage      = document.getElementById('crop-image');
    const cropZoom       = document.getElementById('crop-zoom');
    const cropZoomVal    = document.getElementById('crop-zoom-val');
    const cropResetBtn   = document.getElementById('crop-reset-btn');
    const changeBtn      = document.getElementById('change-photo-btn');
    const nameInput      = document.getElementById('name-input');
    const generateBtn    = document.getElementById('generate-btn');
    const printBtn       = document.getElementById('print-btn');
    const previewEmpty   = document.getElementById('preview-empty');
    const previewContent = document.getElementById('preview-content');
    const previewScroll  = document.getElementById('preview-scroll');
    const previewInfo    = document.getElementById('preview-info');
    const printContainer = document.getElementById('print-container');
    const showBorder     = document.getElementById('show-border');
    const showLabels     = document.getElementById('show-labels');

    // ---- State ----
    let uploadedImage = null;   // HTMLImageElement with full-res photo
    let canvases = [];          // rendered output canvases

    // Crop state
    let crop = { x: 0, y: 0, scale: 1 };      // position of image inside viewport
    let dragState = null;                       // { startX, startY, origX, origY }
    let viewportW = 260, viewportH = 320;       // matches CSS

    // ==================================
    //  FILE UPLOAD / DRAG-DROP
    // ==================================
    dropZone.addEventListener('click', () => fileInput.click());

    dropZone.addEventListener('dragover', e => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('drag-over');
    });

    dropZone.addEventListener('drop', e => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        const file = e.dataTransfer.files[0];
        if (file && file.type.startsWith('image/')) loadImage(file);
    });

    fileInput.addEventListener('change', () => {
        const file = fileInput.files[0];
        if (file) loadImage(file);
    });

    changeBtn.addEventListener('click', () => {
        uploadedImage = null;
        cropImage.src = '';
        cropEditor.classList.add('hidden');
        dropZone.classList.remove('hidden');
        generateBtn.disabled = true;
        fileInput.value = '';
        previewEmpty.classList.remove('hidden');
        previewContent.classList.add('hidden');
    });

    function loadImage(file) {
        const reader = new FileReader();
        reader.onload = e => {
            const img = new Image();
            img.onload = () => {
                uploadedImage = img;
                cropImage.src = e.target.result;
                dropZone.classList.add('hidden');
                cropEditor.classList.remove('hidden');
                generateBtn.disabled = false;

                // Calculate initial fit: fill the viewport (cover)
                initCrop();
                updateCropPreview();
                generateTemplate();
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }

    // ==================================
    //  CROP: INIT / RESET
    // ==================================
    function initCrop() {
        if (!uploadedImage) return;
        const imgW = uploadedImage.width;
        const imgH = uploadedImage.height;

        // Cover fit: scale so the image fills the viewport entirely
        const scaleX = viewportW / imgW;
        const scaleY = viewportH / imgH;
        const baseScale = Math.max(scaleX, scaleY);

        crop.scale = baseScale;

        // Center the image
        const scaledW = imgW * baseScale;
        const scaledH = imgH * baseScale;
        crop.x = (viewportW - scaledW) / 2;
        crop.y = (viewportH - scaledH) / 2;

        // Set zoom slider to 100% (base)
        cropZoom.value = 100;
        cropZoomVal.textContent = '100%';

        // Store base scale for zoom calculations
        crop.baseScale = baseScale;
    }

    function updateCropPreview() {
        cropImage.style.transform = `translate(${crop.x}px, ${crop.y}px) scale(${crop.scale})`;
    }

    cropResetBtn.addEventListener('click', () => {
        initCrop();
        updateCropPreview();
        generateTemplate();
    });

    // ==================================
    //  CROP: DRAG TO REPOSITION
    // ==================================
    cropViewport.addEventListener('mousedown', onDragStart);
    cropViewport.addEventListener('touchstart', onDragStart, { passive: false });

    function onDragStart(e) {
        e.preventDefault();
        const pt = getPointer(e);
        dragState = { startX: pt.x, startY: pt.y, origX: crop.x, origY: crop.y };

        document.addEventListener('mousemove', onDragMove);
        document.addEventListener('mouseup', onDragEnd);
        document.addEventListener('touchmove', onDragMove, { passive: false });
        document.addEventListener('touchend', onDragEnd);
    }

    function onDragMove(e) {
        if (!dragState) return;
        e.preventDefault();
        const pt = getPointer(e);
        const dx = pt.x - dragState.startX;
        const dy = pt.y - dragState.startY;

        crop.x = dragState.origX + dx;
        crop.y = dragState.origY + dy;

        clampCrop();
        updateCropPreview();
    }

    function onDragEnd() {
        dragState = null;
        document.removeEventListener('mousemove', onDragMove);
        document.removeEventListener('mouseup', onDragEnd);
        document.removeEventListener('touchmove', onDragMove);
        document.removeEventListener('touchend', onDragEnd);

        // Regenerate template after drag
        generateTemplate();
    }

    function getPointer(e) {
        if (e.touches && e.touches.length > 0) {
            return { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }
        return { x: e.clientX, y: e.clientY };
    }

    function clampCrop() {
        // Keep the image filling the viewport — don't let edges show
        const imgW = uploadedImage.width;
        const imgH = uploadedImage.height;
        const scaledW = imgW * crop.scale;
        const scaledH = imgH * crop.scale;

        // Max x is 0 (left edge of image at left edge of viewport)
        // Min x is viewportW - scaledW (right edge of image at right edge of viewport)
        crop.x = Math.min(0, Math.max(viewportW - scaledW, crop.x));
        crop.y = Math.min(0, Math.max(viewportH - scaledH, crop.y));
    }

    // ==================================
    //  CROP: ZOOM SLIDER
    // ==================================
    cropZoom.addEventListener('input', () => {
        if (!uploadedImage) return;
        const zoomPct = parseInt(cropZoom.value);
        cropZoomVal.textContent = zoomPct + '%';

        // Center of viewport before zoom
        const cx = viewportW / 2;
        const cy = viewportH / 2;

        // Point on image that's at center of viewport
        const imgCx = (cx - crop.x) / crop.scale;
        const imgCy = (cy - crop.y) / crop.scale;

        // New scale
        crop.scale = crop.baseScale * (zoomPct / 100);

        // Adjust position so that the same image point stays at viewport center
        crop.x = cx - imgCx * crop.scale;
        crop.y = cy - imgCy * crop.scale;

        clampCrop();
        updateCropPreview();
    });

    // Regenerate on zoom end (mouseup on slider)
    cropZoom.addEventListener('change', () => {
        generateTemplate();
    });

    // ==================================
    //  UI INTERACTIVITY
    // ==================================

    // Radio cards
    document.querySelectorAll('.radio-card').forEach(card => {
        card.addEventListener('click', () => {
            card.closest('.radio-group').querySelectorAll('.radio-card').forEach(c => c.classList.remove('active'));
            card.classList.add('active');
            if (uploadedImage) generateTemplate();
        });
    });

    // Checkbox cards
    document.querySelectorAll('.checkbox-card').forEach(card => {
        card.addEventListener('click', () => {
            const cb = card.querySelector('input');
            setTimeout(() => {
                card.classList.toggle('active', cb.checked);
                if (uploadedImage) generateTemplate();
            }, 0);
        });
    });

    // Color swatches
    document.querySelectorAll('.color-swatch').forEach(swatch => {
        swatch.addEventListener('click', () => {
            document.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
            swatch.classList.add('active');
            if (uploadedImage) generateTemplate();
        });
    });

    // Toggles
    showBorder.addEventListener('change', () => { if (uploadedImage) generateTemplate(); });
    showLabels.addEventListener('change', () => { if (uploadedImage) generateTemplate(); });
    nameInput.addEventListener('input', () => { if (uploadedImage) generateTemplate(); });

    // Generate button
    generateBtn.addEventListener('click', generateTemplate);

    // Print button
    printBtn.addEventListener('click', () => {
        printContainer.innerHTML = '';
        canvases.forEach(c => {
            const clone = document.createElement('canvas');
            clone.width = c.width;
            clone.height = c.height;
            clone.getContext('2d').drawImage(c, 0, 0);
            clone.style.width = '100%';
            printContainer.appendChild(clone);
        });
        setTimeout(() => window.print(), 200);
    });

    // ==================================
    //  TEMPLATE GENERATION
    // ==================================
    function generateTemplate() {
        if (!uploadedImage) return;

        const paperKey = document.querySelector('input[name="paper-size"]:checked').value;
        const paper = PAPERS[paperKey];
        const bgColor = document.querySelector('input[name="bg-color"]:checked').value;
        const borders = showBorder.checked;
        const labels = showLabels.checked;
        const personName = nameInput.value.trim().toUpperCase();

        // Collect selected sizes
        const selectedSizes = [];
        document.querySelectorAll('input[name="id-size"]:checked').forEach(cb => {
            selectedSizes.push(cb.value);
        });

        if (selectedSizes.length === 0) {
            previewEmpty.classList.remove('hidden');
            previewContent.classList.add('hidden');
            return;
        }

        // Build layout sections
        const sections = selectedSizes.map(key => {
            const size = SIZES[key];
            const cellW = size.w + (borders ? BORDER_WIDTH * 2 : 0);
            const cellH = size.h + (borders ? BORDER_WIDTH * 2 : 0) + (size.nameBelow ? NAME_STRIP_HEIGHT : 0);
            return { key, size, cellW, cellH };
        });

        canvases = [];
        const canvas = document.createElement('canvas');
        canvas.width = paper.w;
        canvas.height = paper.h;
        const ctx = canvas.getContext('2d');

        // White page background
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, paper.w, paper.h);

        // Title
        const titleBarW = Math.round(3 * IN);
        const titleBarH = Math.round(0.36 * IN);
        const titleBarX = (paper.w - titleBarW) / 2;
        const titleBarY = PAGE_MARGIN * 0.3;
        const titleBarR = Math.round(0.12 * IN);

        ctx.fillStyle = '#111111';
        roundRect(ctx, titleBarX, titleBarY, titleBarW, titleBarH, titleBarR);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `900 ${Math.round(0.2 * IN)}px Inter, Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ID TEMPLATE SIZE', paper.w / 2, titleBarY + titleBarH / 2 + 1);

        let cursorY = titleBarY + titleBarH + Math.round(0.18 * IN);

        // Draw each section
        sections.forEach(section => {
            const { key, size, cellW, cellH } = section;
            const usableW = paper.w - PAGE_MARGIN * 2;

            const sectionLabelH = labels ? LABEL_MARGIN : Math.round(0.08 * IN);
            if (labels) {
                ctx.fillStyle = '#333333';
                ctx.font = `bold ${LABEL_FONT_SIZE}px Inter, Arial, sans-serif`;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';

                const labelText = size.label + (size.nameBelow ? '  with name' : '');
                ctx.save();
                ctx.translate(PAGE_MARGIN * 0.5, cursorY + cellH / 2);
                ctx.rotate(-Math.PI / 2);
                ctx.fillText(labelText, 0, 0);
                ctx.restore();
            }

            const labelOffsetX = labels ? Math.round(0.35 * IN) : 0;
            const photoUsableW = usableW - labelOffsetX;
            const photoCols = Math.max(1, Math.floor((photoUsableW + CELL_GAP) / (cellW + CELL_GAP)));

            const totalRowW = photoCols * cellW + (photoCols - 1) * CELL_GAP;
            let startX = PAGE_MARGIN + labelOffsetX + (photoUsableW - totalRowW) / 2;

            for (let i = 0; i < photoCols; i++) {
                const x = startX + i * (cellW + CELL_GAP);
                const y = cursorY;
                drawPhotoCell(ctx, uploadedImage, x, y, size, bgColor, borders, size.nameBelow ? personName : null);
            }

            cursorY += cellH + Math.round(0.15 * IN);
        });

        canvases.push(canvas);

        // Show preview
        previewEmpty.classList.add('hidden');
        previewContent.classList.remove('hidden');
        previewScroll.innerHTML = '';
        canvases.forEach(c => previewScroll.appendChild(c));

        previewInfo.textContent = `${paper.label} · ${canvases.length} page(s) · ${DPI} DPI`;
    }

    // ==================================
    //  DRAW HELPERS
    // ==================================

    function drawPhotoCell(ctx, img, x, y, size, bgColor, border, name) {
        const bw = border ? BORDER_WIDTH : 0;

        // Border rectangle
        if (border) {
            ctx.strokeStyle = '#222222';
            ctx.lineWidth = BORDER_WIDTH;
            const totalH = size.h + bw * 2 + (name ? NAME_STRIP_HEIGHT : 0);
            ctx.strokeRect(x, y, size.w + bw * 2, totalH);
        }

        // Photo area
        const photoX = x + bw;
        const photoY = y + bw;

        if (bgColor !== 'transparent') {
            ctx.fillStyle = bgColor;
            ctx.fillRect(photoX, photoY, size.w, size.h);
        }

        // Draw image using crop state (manual crop from viewport)
        drawImageWithCrop(ctx, img, photoX, photoY, size.w, size.h);

        // Name strip
        if (name) {
            const nameY = photoY + size.h;
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(photoX, nameY, size.w, NAME_STRIP_HEIGHT);

            if (border) {
                ctx.strokeStyle = '#222222';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(photoX, nameY);
                ctx.lineTo(photoX + size.w, nameY);
                ctx.stroke();
            }

            ctx.fillStyle = '#111111';
            const nameFontSize = Math.min(Math.round(NAME_STRIP_HEIGHT * 0.5), Math.round(size.w * 0.08));
            ctx.font = `600 ${nameFontSize}px Inter, Arial, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(name || '', photoX + size.w / 2, nameY + NAME_STRIP_HEIGHT / 2);
        }
    }

    /**
     * Draw image using the user's crop/zoom/pan settings.
     * All cell sizes share the same center point from the viewport,
     * so 1x1, 2x2, and passport all frame the face identically.
     */
    function drawImageWithCrop(ctx, img, dx, dy, dw, dh) {
        // Find the center of the viewport in original image coordinates
        const centerImgX = (viewportW / 2 - crop.x) / crop.scale;
        const centerImgY = (viewportH / 2 - crop.y) / crop.scale;

        // Use the visible height in image coords as the reference "zoom level"
        const visibleImgH = viewportH / crop.scale;

        // For this cell, calculate source dimensions centered on the same point
        const cellAspect = dw / dh;

        // Start with the full visible height, derive width from aspect ratio
        let srcH = visibleImgH;
        let srcW = srcH * cellAspect;

        // If srcW exceeds image width, fit by width instead
        if (srcW > img.width) {
            srcW = img.width;
            srcH = srcW / cellAspect;
        }
        // If srcH exceeds image height, fit by height
        if (srcH > img.height) {
            srcH = img.height;
            srcW = srcH * cellAspect;
        }

        // Center on the same point as the viewport center
        let srcX = centerImgX - srcW / 2;
        let srcY = centerImgY - srcH / 2;

        // Clamp to image bounds
        srcX = Math.max(0, Math.min(img.width - srcW, srcX));
        srcY = Math.max(0, Math.min(img.height - srcH, srcY));

        ctx.drawImage(img, srcX, srcY, srcW, srcH, dx, dy, dw, dh);
    }

    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }

})();

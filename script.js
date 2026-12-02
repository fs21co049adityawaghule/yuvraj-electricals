// =============================================
// YUVRAJ ELECTRICALS - Main JavaScript
// =============================================

(function () {
  'use strict';

  const ALLOWED_EXTENSIONS = new Set([
    '.png', '.jpg', '.jpeg', '.webp', '.gif',
    '.pdf', '.doc', '.docx', '.ppt', '.pptx',
    '.xls', '.xlsx', '.csv', '.txt', '.zip',
    '.dwg', '.dxf'
  ]);
  const MAX_FILE_SIZE = 4 * 1024 * 1024; // 4 MB per file
  const MAX_FILES = 5;

  // ---- Navbar Scroll Effect ----
  const navbar = document.getElementById('navbar');
  if (navbar) {
    window.addEventListener('scroll', () => {
      navbar.classList.toggle('scrolled', window.scrollY > 40);
    }, { passive: true });
  }

  // ---- Mobile Menu ----
  const hamburger = document.getElementById('hamburger');
  const mobileMenu = document.getElementById('mobileMenu');

  if (hamburger && mobileMenu) {
    hamburger.addEventListener('click', () => {
      const isOpen = mobileMenu.classList.toggle('open');
      hamburger.classList.toggle('open', isOpen);
      hamburger.setAttribute('aria-expanded', isOpen);
    });

    mobileMenu.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        mobileMenu.classList.remove('open');
        hamburger.classList.remove('open');
        hamburger.setAttribute('aria-expanded', false);
      });
    });
  }

  // ---- Active Nav Link ----
  function setActiveNavLink() {
    const pathname = window.location.pathname;
    const currentPage = pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.nav-links a, .mobile-menu a').forEach(link => {
      const href = link.getAttribute('href') || '';
      if (
        href === currentPage ||
        (currentPage === '' && href === '/index.html') ||
        (pathname.startsWith('/services') && href.includes('services'))
      ) {
        link.classList.add('active');
      }
    });
  }
  setActiveNavLink();

  // ---- Hero Image Slider ----
  const heroSlider = document.getElementById('heroSlider');
  if (heroSlider) {
    const slides = Array.from(heroSlider.querySelectorAll('.hero-slide'));
    const dots = Array.from(heroSlider.querySelectorAll('.slider-dot'));
    const prevBtn = heroSlider.querySelector('.slider-arrow.prev');
    const nextBtn = heroSlider.querySelector('.slider-arrow.next');
    let current = 0;
    let timer = null;

    function goToSlide(index) {
      if (!slides.length) return;
      current = (index + slides.length) % slides.length;
      slides.forEach((s, i) => s.classList.toggle('active', i === current));
      dots.forEach((d, i) => {
        d.classList.toggle('active', i === current);
        d.setAttribute('aria-selected', String(i === current));
      });
    }

    function startAutoSlide() {
      stopAutoSlide();
      timer = setInterval(() => goToSlide(current + 1), 4200);
    }

    function stopAutoSlide() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        goToSlide(current - 1);
        startAutoSlide();
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        goToSlide(current + 1);
        startAutoSlide();
      });
    }
    dots.forEach((dot, idx) => {
      dot.addEventListener('click', () => {
        goToSlide(idx);
        startAutoSlide();
      });
    });

    heroSlider.addEventListener('mouseenter', stopAutoSlide);
    heroSlider.addEventListener('mouseleave', startAutoSlide);
    heroSlider.addEventListener('focusin', stopAutoSlide);
    heroSlider.addEventListener('focusout', startAutoSlide);

    goToSlide(0);
    startAutoSlide();
  }

  // ---- Back to Top ----
  const backToTop = document.getElementById('backToTop');
  if (backToTop) {
    window.addEventListener('scroll', () => {
      backToTop.classList.toggle('visible', window.scrollY > 300);
    }, { passive: true });

    backToTop.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // ---- Enquiry Form with Attachments + Backend Save + WhatsApp ----
  const enquiryForm = document.getElementById('enquiryForm');
  if (enquiryForm) {
    const urlParams = new URLSearchParams(window.location.search);
    const serviceParam = urlParams.get('service');
    if (serviceParam) {
      const serviceSelect = document.getElementById('serviceRequired');
      if (serviceSelect) {
        for (const opt of serviceSelect.options) {
          if (opt.value === serviceParam) {
            opt.selected = true;
            break;
          }
        }
      }
    }

    const fileInput = document.getElementById('projectFiles');
    const dropZone = document.getElementById('fileDropZone');
    const selectedFilesList = document.getElementById('selectedFilesList');
    const fileErrorEl = document.getElementById('errFiles');
    const progressWrap = document.getElementById('uploadProgressWrap');
    const progressText = document.getElementById('uploadProgressText');
    const progressFill = document.getElementById('uploadProgressFill');
    const formErrorBanner = document.getElementById('formErrorBanner');
    const submitBtn = enquiryForm.querySelector('button[type="submit"]');
    let selectedFiles = [];

    function formatSize(bytes) {
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }

    function showFileError(msg) {
      if (!fileErrorEl) return;
      fileErrorEl.textContent = msg || '';
      fileErrorEl.classList.toggle('show', Boolean(msg));
    }

    function renderSelectedFiles() {
      if (!selectedFilesList) return;
      selectedFilesList.innerHTML = '';
      selectedFiles.forEach((file, idx) => {
        const row = document.createElement('div');
        row.className = 'selected-file-item';

        const meta = document.createElement('div');
        meta.className = 'selected-file-meta';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'selected-file-name';
        nameSpan.textContent = file.name;

        const sizeSpan = document.createElement('span');
        sizeSpan.className = 'selected-file-size';
        sizeSpan.textContent = formatSize(file.size);

        meta.appendChild(nameSpan);
        meta.appendChild(sizeSpan);

        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'file-remove-btn';
        rmBtn.textContent = 'Remove';
        rmBtn.addEventListener('click', () => {
          selectedFiles.splice(idx, 1);
          showFileError('');
          renderSelectedFiles();
        });

        row.appendChild(meta);
        row.appendChild(rmBtn);
        selectedFilesList.appendChild(row);
      });
    }

    function addFiles(fileList) {
      showFileError('');
      const errors = [];
      for (const file of Array.from(fileList || [])) {
        if (selectedFiles.length >= MAX_FILES) {
          errors.push(`Maximum ${MAX_FILES} files can be attached per enquiry.`);
          break;
        }
        const dotIdx = file.name.lastIndexOf('.');
        const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
        if (!ALLOWED_EXTENSIONS.has(ext)) {
          errors.push(`"${file.name}" has an unsupported file format.`);
          continue;
        }
        if (file.size > MAX_FILE_SIZE) {
          errors.push(`"${file.name}" exceeds the 4 MB per-file limit.`);
          continue;
        }
        if (file.size === 0) {
          errors.push(`"${file.name}" is empty.`);
          continue;
        }
        const duplicate = selectedFiles.some(
          f => f.name === file.name && f.size === file.size
        );
        if (!duplicate) {
          selectedFiles.push(file);
        }
      }
      if (errors.length) {
        showFileError(errors.join(' '));
      }
      renderSelectedFiles();
    }

    if (dropZone && fileInput) {
      dropZone.addEventListener('click', () => fileInput.click());
      dropZone.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          fileInput.click();
        }
      });
      fileInput.addEventListener('change', () => {
        addFiles(fileInput.files);
        fileInput.value = '';
      });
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
        addFiles(e.dataTransfer.files);
      });
    }

    function uploadSingleAttachment(file, enquiryId, uploadToken, index, total) {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/enquiries-upload', true);

        xhr.upload.onprogress = function (e) {
          if (e.lengthComputable && progressFill && progressText) {
            const pct = Math.round(((index + e.loaded / e.total) / total) * 100);
            progressFill.style.width = `${pct}%`;
            progressText.textContent = `Uploading file ${index + 1} of ${total}: ${file.name} (${pct}%)`;
          }
        };

        xhr.onload = function () {
          let data = {};
          try {
            data = JSON.parse(xhr.responseText || '{}');
          } catch {
            data = {};
          }
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(data);
          } else {
            reject(new Error(data.error || `Failed to upload "${file.name}" (HTTP ${xhr.status}).`));
          }
        };

        xhr.onerror = function () {
          reject(new Error(`Network error while uploading "${file.name}".`));
        };

        const fd = new FormData();
        fd.append('enquiryId', enquiryId);
        fd.append('uploadToken', uploadToken);
        fd.append('file', file);
        xhr.send(fd);
      });
    }

    enquiryForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (formErrorBanner) {
        formErrorBanner.style.display = 'none';
        formErrorBanner.textContent = '';
      }
      if (!validateForm()) return;

      const originalBtnHtml = submitBtn ? submitBtn.innerHTML : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving Enquiry...';
      }

      try {
        const payload = {
          customerName: document.getElementById('customerName')?.value.trim() || '',
          companyName: document.getElementById('companyName')?.value.trim() || '',
          phoneNumber: document.getElementById('phoneNumber')?.value.trim() || '',
          emailAddress: document.getElementById('emailAddress')?.value.trim() || '',
          serviceRequired: document.getElementById('serviceRequired')?.value || '',
          panelType: document.getElementById('panelType')?.value.trim() || '',
          projectDesc: document.getElementById('projectDesc')?.value.trim() || '',
          quantity: document.getElementById('quantity')?.value.trim() || '',
          contactMethod: document.querySelector('input[name="contactMethod"]:checked')?.value || 'WhatsApp',
        };

        const resp = await fetch('/api/enquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.error || 'Could not save your enquiry. Please try again.');
        }

        const enquiryId = data.enquiry.id;
        const enquiryRef = data.enquiry.enquiry_ref;
        const uploadToken = data.uploadToken;
        const uploadedNames = [];

        if (selectedFiles.length > 0) {
          if (progressWrap) progressWrap.style.display = 'block';
          for (let i = 0; i < selectedFiles.length; i++) {
            const file = selectedFiles[i];
            await uploadSingleAttachment(file, enquiryId, uploadToken, i, selectedFiles.length);
            uploadedNames.push(file.name);
          }
          if (progressFill) progressFill.style.width = '100%';
          if (progressText) progressText.textContent = `Uploaded ${uploadedNames.length} file(s) successfully.`;
        }

        const msg = buildWhatsAppMessage(enquiryRef, uploadedNames);
        const waUrl = `https://wa.me/919920124975?text=${encodeURIComponent(msg)}`;
        showFormSuccess(enquiryRef, uploadedNames.length, waUrl);

        enquiryForm.reset();
        selectedFiles = [];
        renderSelectedFiles();
      } catch (err) {
        if (progressWrap) progressWrap.style.display = 'none';
        if (formErrorBanner) {
          formErrorBanner.textContent = err.message || 'Submission failed. Please check your connection or contact us via WhatsApp/Phone.';
          formErrorBanner.style.display = 'block';
          formErrorBanner.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnHtml;
        }
      }
    });
  }

  function validateForm() {
    let valid = true;
    const fields = [
      { id: 'customerName', errId: 'errName', validate: v => v.trim().length >= 2, msg: 'Please enter your name (at least 2 characters).' },
      { id: 'phoneNumber', errId: 'errPhone', validate: v => /^[6-9]\d{9}$/.test(v.trim().replace(/\s+/g, '')), msg: 'Please enter a valid 10-digit Indian mobile number.' },
      { id: 'serviceRequired', errId: 'errService', validate: v => v !== '', msg: 'Please select a service.' },
      { id: 'projectDesc', errId: 'errDesc', validate: v => v.trim().length >= 10, msg: 'Please describe your requirements (at least 10 characters).' },
    ];

    const emailEl = document.getElementById('emailAddress');
    if (emailEl) {
      const val = emailEl.value.trim();
      const emailValid = !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
      const emailErr = document.getElementById('errEmail');
      setFieldError(emailEl, emailErr, emailValid ? '' : 'Please enter a valid email address.');
      if (!emailValid) valid = false;
    }

    fields.forEach(f => {
      const el = document.getElementById(f.id);
      const errEl = document.getElementById(f.errId);
      if (!el) return;
      const isValid = f.validate(el.value);
      setFieldError(el, errEl, isValid ? '' : f.msg);
      if (!isValid) valid = false;
    });

    return valid;
  }

  function setFieldError(el, errEl, msg) {
    if (msg) {
      el.classList.add('error');
      if (errEl) { errEl.textContent = msg; errEl.classList.add('show'); }
    } else {
      el.classList.remove('error');
      if (errEl) { errEl.textContent = ''; errEl.classList.remove('show'); }
    }
  }

  document.querySelectorAll('#enquiryForm input, #enquiryForm select, #enquiryForm textarea').forEach(el => {
    el.addEventListener('input', () => {
      el.classList.remove('error');
      const errId = el.getAttribute('data-err');
      if (errId) {
        const errEl = document.getElementById(errId);
        if (errEl) errEl.classList.remove('show');
      }
    });
  });

  function buildWhatsAppMessage(enquiryRef, uploadedNames = []) {
    const name = document.getElementById('customerName')?.value.trim() || '';
    const company = document.getElementById('companyName')?.value.trim() || '';
    const phone = document.getElementById('phoneNumber')?.value.trim() || '';
    const email = document.getElementById('emailAddress')?.value.trim() || '';
    const service = document.getElementById('serviceRequired')?.value || '';
    const panelType = document.getElementById('panelType')?.value.trim() || '';
    const desc = document.getElementById('projectDesc')?.value.trim() || '';
    const qty = document.getElementById('quantity')?.value.trim() || '';
    const contactMethod = document.querySelector('input[name="contactMethod"]:checked')?.value || 'WhatsApp';

    let msg = `Hello Yuvraj Electricals,\n\nI have submitted an enquiry (${enquiryRef || 'Website'}).\n\n`;
    msg += `*Enquiry Details*\n`;
    msg += `─────────────────\n`;
    msg += `*Name:* ${name}\n`;
    if (company) msg += `*Company:* ${company}\n`;
    msg += `*Phone:* ${phone}\n`;
    if (email) msg += `*Email:* ${email}\n`;
    msg += `*Service Required:* ${service}\n`;
    if (panelType) msg += `*Panel Type:* ${panelType}\n`;
    if (qty) msg += `*Quantity:* ${qty}\n`;
    msg += `*Preferred Contact:* ${contactMethod}\n`;
    if (uploadedNames.length > 0) {
      msg += `*Attached Files:* ${uploadedNames.join(', ')}\n`;
    }
    msg += `\n*Project Description:*\n${desc}\n`;
    msg += `\nKindly provide a quotation at your earliest convenience. Thank you!`;
    return msg;
  }

  function showFormSuccess(enquiryRef, fileCount, waUrl) {
    const successEl = document.getElementById('formSuccess');
    if (successEl) {
      const refText = document.getElementById('successEnquiryRef');
      const waLink = document.getElementById('successWaLink');
      if (refText) {
        refText.textContent = `Reference: ${enquiryRef}${fileCount > 0 ? ` (${fileCount} file(s) uploaded)` : ''}`;
      }
      if (waLink && waUrl) {
        waLink.href = waUrl;
      }
      successEl.style.display = 'block';
      successEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  // ---- Enquire Now Buttons ----
  document.querySelectorAll('[data-service-enquire]').forEach(btn => {
    btn.addEventListener('click', () => {
      const service = btn.getAttribute('data-service-enquire');
      window.location.href = `/contact.html?service=${encodeURIComponent(service)}`;
    });
  });

})();

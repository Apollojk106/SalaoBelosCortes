// Página inicial: menu, galeria, mapa sob demanda, agendamento e FAQ
(function () {
      function numeroWhatsapp() { return window.SALAO_WHATSAPP || '5511998688653'; }

      // Menu Mobile
      var menuToggle = document.getElementById('mobile-menu-toggle');
      var menuDrawer = document.getElementById('mobile-menu-drawer');
      if (menuToggle && menuDrawer) {
        menuToggle.addEventListener('click', function () {
          var isHidden = menuDrawer.hasAttribute('hidden');
          if (isHidden) {
            menuDrawer.removeAttribute('hidden');
            menuToggle.setAttribute('aria-expanded', 'true');
          } else {
            menuDrawer.setAttribute('hidden', '');
            menuToggle.setAttribute('aria-expanded', 'false');
          }
        });
        document.querySelectorAll('.mobile-nav-link').forEach(function (link) {
          link.addEventListener('click', function () {
            menuDrawer.setAttribute('hidden', '');
            menuToggle.setAttribute('aria-expanded', 'false');
          });
        });
      }

      // Pré-selecionar serviço no formulário
      var serviceSelect = document.getElementById('booking-service');
      document.querySelectorAll('.preselect-link, .service-book-btn').forEach(function (el) {
        el.addEventListener('click', function () {
          var svc = el.getAttribute('data-preselect') || el.getAttribute('data-service');
          if (svc && serviceSelect) {
            serviceSelect.value = svc;
          }
        });
      });

      // Data mínima: a partir de amanhã no input date
      var dateInput = document.getElementById('booking-date');
      if (dateInput) {
        // Amanhã no horário local (não aceita hoje)
        var amanha = new Date();
        amanha.setDate(amanha.getDate() + 1);
        var amanhaIso = amanha.getFullYear() + '-' + String(amanha.getMonth() + 1).padStart(2, '0') + '-' + String(amanha.getDate()).padStart(2, '0');
        dateInput.setAttribute('min', amanhaIso);
        dateInput.value = amanhaIso;
      }

      // Envio do formulário para WhatsApp
      var bookingForm = document.getElementById('booking-form');
      if (bookingForm) {
        bookingForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var nome = (document.getElementById('booking-name').value || '').trim();
          var servico = document.getElementById('booking-service').value;
          var dataRaw = document.getElementById('booking-date').value;
          var hora = document.getElementById('booking-time').value;

          var dataFormatada = dataRaw;
          if (dataRaw && dataRaw.indexOf('-') !== -1) {
            var parts = dataRaw.split('-');
            dataFormatada = parts[2] + '/' + parts[1] + '/' + parts[0];
          }

          var msg = 'Olá, quero agendar ' + servico + ' para ' + dataFormatada + ' às ' + hora + '. Meu nome é ' + nome + '.';
          var url = 'https://wa.me/' + numeroWhatsapp() + '?text=' + encodeURIComponent(msg);
          window.open(url, '_blank', 'noopener,noreferrer');
        });
      }

      // Galeria Lightbox
      var lightbox = document.getElementById('gallery-lightbox');
      var lightboxImg = document.getElementById('lightbox-img');
      var lightboxCaption = document.getElementById('lightbox-caption');
      var lightboxClose = document.getElementById('lightbox-close');

      function closeLightbox() {
        if (lightbox) lightbox.setAttribute('hidden', '');
      }

      document.querySelectorAll('.gallery-item').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!lightbox || !lightboxImg) return;
          lightboxImg.src = btn.getAttribute('data-gallery-src') || '';
          lightboxImg.alt = btn.getAttribute('data-gallery-caption') || '';
          if (lightboxCaption) lightboxCaption.textContent = btn.getAttribute('data-gallery-caption') || '';
          lightbox.removeAttribute('hidden');
        });
      });

      if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
      if (lightbox) {
        lightbox.addEventListener('click', function (e) {
          if (e.target === lightbox) closeLightbox();
        });
      }

      // Mapa sob demanda
      var loadMapBtn = document.getElementById('load-map-btn');
      var mapContainer = document.getElementById('map-container');
      if (loadMapBtn && mapContainer) {
        loadMapBtn.addEventListener('click', function () {
          mapContainer.className = 'rounded-md overflow-hidden border border-outline-variant bg-surface-container-low min-h-[360px]';
          mapContainer.innerHTML = '<iframe title="Mapa Salão Belos Cortes" src="https://maps.google.com/maps?q=Rua%20Caratuba%2C%20118%20-%20Jardim%20Maria%20Duarte%2C%20S%C3%A3o%20Paulo%20-%20SP%2C%2005752-420&t=&z=16&ie=UTF8&iwloc=&output=embed" class="w-full h-[360px] border-0" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>';
        });
      }

      // Modal Política de Privacidade
      var privacyModal = document.getElementById('privacy-modal');
      var openPrivacy = document.getElementById('open-privacy-btn');
      var closePrivacy = document.getElementById('close-privacy-btn');
      if (openPrivacy && privacyModal) {
        openPrivacy.addEventListener('click', function () { privacyModal.removeAttribute('hidden'); });
      }
      if (closePrivacy && privacyModal) {
        closePrivacy.addEventListener('click', function () { privacyModal.setAttribute('hidden', ''); });
      }

      // Fechar modais com Escape
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          closeLightbox();
          if (privacyModal) privacyModal.setAttribute('hidden', '');
        }
      });

      // Animação suave ao rolar
      if ('IntersectionObserver' in window) {
        var observer = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.remove('reveal-pending');
              observer.unobserve(entry.target);
            }
          });
        }, { threshold: 0.08 });

        document.querySelectorAll('.reveal-section').forEach(function (sec) {
          sec.classList.add('reveal-pending');
          observer.observe(sec);
        });
      }
    })();

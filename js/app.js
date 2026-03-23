// ============================================
//  BUENARDO BURGERS — JS
// ============================================


// ---- NAVBAR: scroll effect ----
const navbar = document.getElementById('navbar');

window.addEventListener('scroll', () => {
     if (window.scrollY > 50) {
          navbar.classList.add('scrolled');
     } else {
          navbar.classList.remove('scrolled');
     }
});


// ---- NAVBAR: responsive mobile ----
const btnAbrir   = document.getElementById('btnAbrir');
const btnCerrar  = document.getElementById('btnCerrar');
const navLinks   = document.getElementById('navLinks');

btnAbrir.addEventListener('click', () => {
     navLinks.classList.add('active');
});

btnCerrar.addEventListener('click', () => {
     navLinks.classList.remove('active');
});

// Cerrar al hacer click en un enlace
navLinks.querySelectorAll('a').forEach(link => {
     link.addEventListener('click', () => {
          navLinks.classList.remove('active');
     });
});


// ---- FILTRO DE MENÚ ----
const filtros     = document.querySelectorAll('.filtro-btn');
const burgerCards = document.querySelectorAll('.burger-card');

filtros.forEach(btn => {
     btn.addEventListener('click', () => {
          // Actualizar botón activo
          filtros.forEach(b => b.classList.remove('active'));
          btn.classList.add('active');

          const filtro = btn.dataset.filtro;

          burgerCards.forEach(card => {
               if (filtro === 'todos' || card.dataset.categoria === filtro) {
                    card.classList.remove('oculto');
                    card.style.animation = 'fadeIn 0.4s ease';
               } else {
                    card.classList.add('oculto');
               }
          });
     });
});


// ---- BOTÓN AGREGAR (feedback visual) ----
document.querySelectorAll('.btn-agregar').forEach(btn => {
     btn.addEventListener('click', function () {
          const original = this.innerHTML;
          this.innerHTML = '<i class="fas fa-check"></i> Agregado';
          this.style.background = '#1e7e34';
          this.style.borderColor = '#1e7e34';
          this.style.color = '#fff';
          setTimeout(() => {
               this.innerHTML = original;
               this.style.background = '';
               this.style.borderColor = '';
               this.style.color = '';
          }, 1500);
     });
});


// ---- FORMULARIO ----
const formulario  = document.getElementById('formulario');
const alerta      = document.getElementById('alerta');
const alertaError = document.getElementById('alerta-error');

function mostrarAlerta(el, tiempo = 3000) {
     el.classList.remove('hide');
     el.classList.add('show');
     setTimeout(() => {
          el.classList.remove('show');
          el.classList.add('hide');
     }, tiempo);
}

formulario.addEventListener('submit', function (e) {
     e.preventDefault();

     const nombre  = document.getElementById('nombre').value.trim();
     const telefono = document.getElementById('telefono').value.trim();
     const pedido  = document.getElementById('pedido').value.trim();

     if (!nombre || !telefono || !pedido) {
          mostrarAlerta(alertaError);
          return;
     }

     // Éxito
     document.getElementById('alerta-msg').textContent =
          `¡Pedido recibido, ${nombre}! Te contactamos pronto.`;
     mostrarAlerta(alerta);

     this.reset();
});


// ---- SCROLL TOP ----
const btnTop = document.getElementById('btn-top');

window.addEventListener('scroll', () => {
     if (window.scrollY > 400) {
          btnTop.classList.add('visible');
     } else {
          btnTop.classList.remove('visible');
     }
});

btnTop.addEventListener('click', () => {
     window.scrollTo({ top: 0, behavior: 'smooth' });
});


// ---- ANIMACIÓN DE ENTRADA (Intersection Observer) ----
const observador = new IntersectionObserver((entries) => {
     entries.forEach(entry => {
          if (entry.isIntersecting) {
               entry.target.style.opacity = '1';
               entry.target.style.transform = 'translateY(0)';
          }
     });
}, { threshold: 0.1 });

document.querySelectorAll('.burger-card, .feature, .testimonio-card, .info-item').forEach(el => {
     el.style.opacity = '0';
     el.style.transform = 'translateY(30px)';
     el.style.transition = 'opacity 0.6s ease, transform 0.6s ease';
     observador.observe(el);
});

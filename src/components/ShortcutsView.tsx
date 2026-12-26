import React from 'react';

interface ShortcutsViewProps {
  onBackToStudio: () => void;
}

const SHORTCUTS = [
  { keys: 'Alt + R', action: 'Iniciar o detener la grabación' },
  { keys: 'Alt + P', action: 'Pausar o reanudar la grabación activa' },
  { keys: 'Alt + M', action: 'Silenciar o activar el micrófono' },
  { keys: 'Alt + C', action: 'Mostrar u ocultar la capa de cámara' },
  { keys: 'Esc', action: 'Cerrar la vista previa de exportación' },
];

export const ShortcutsView: React.FC<ShortcutsViewProps> = ({ onBackToStudio }) => {
  return (
    <div className="flex-1 overflow-y-auto studio-scroll px-6 lg:px-10 py-10">
      <div className="max-w-2xl mx-auto space-y-10">
        <div className="space-y-1.5 border-b border-white/[0.08] pb-5">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
            Atajos y guía rápida
          </h1>
          <p className="text-sm text-[#98a1ae]">
            Controla la grabación sin interrumpir tu presentación.
          </p>
        </div>

        <section className="space-y-1">
          <h2 className="text-xs font-medium text-[#98a1ae] mb-3">
            Atajos de teclado
          </h2>
          <div className="divide-y divide-white/[0.07] border-t border-b border-white/[0.07]">
            {SHORTCUTS.map((item) => (
              <div
                key={item.keys}
                className="flex items-center justify-between gap-4 py-3.5 text-sm"
              >
                <span className="text-[#d1d5db]">{item.action}</span>
                <kbd className="px-2.5 py-1 rounded-md bg-[#1c2026] ring-1 ring-white/12 font-mono text-xs text-white whitespace-nowrap">
                  {item.keys}
                </kbd>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-xs font-medium text-[#98a1ae]">
            Consejos para mejores grabaciones
          </h2>
          <div className="space-y-3 text-sm text-[#b9c1cc] leading-relaxed">
            <p>
              <strong className="text-white font-medium">Audio del equipo:</strong>{' '}
              Al seleccionar una pantalla o pestaña del navegador, marca la casilla{' '}
              <em>Compartir audio del sistema</em> o <em>Compartir audio de la pestaña</em>{' '}
              para mezclarlo con tu micrófono en la pista final.
            </p>
            <p>
              <strong className="text-white font-medium">Área personalizada:</strong>{' '}
              Elige el modo <em>Área libre</em>, comparte una pantalla o ventana y ajusta los cuatro tiradores azules sobre el lienzo para grabar solo la región que necesitas.
            </p>
            <p>
              <strong className="text-white font-medium">Máscaras de cámara en vivo:</strong>{' '}
              Puedes arrastrar, redimensionar, cambiar la opacidad, alternar el efecto espejo o modificar la forma de la cámara incluso mientras la grabación está en curso.
            </p>
            <p>
              <strong className="text-white font-medium">Exportación multiformato:</strong>{' '}
              Cada captura se guarda al instante en formato nativo y puedes exportarla directamente a MP4 (H.264), MOV, MKV, AVI, WebM (VP9), GIF animado o MP3.
            </p>
          </div>
        </section>

        <div>
          <button
            type="button"
            onClick={onBackToStudio}
            className="px-4 py-2.5 rounded-lg bg-[#f1f3f6] text-[#0e1013] text-sm font-medium hover:bg-white transition-colors cursor-pointer"
          >
            Volver al estudio
          </button>
        </div>
      </div>
    </div>
  );
};

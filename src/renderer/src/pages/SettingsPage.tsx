import { APP_VERSION } from '../lib/format'
import { PageHeading } from '../components/Shell'

const recognizedExamples = [
  ['[Grupo] Título - 05 (1080p) [HASH]', 'Episódio 5'],
  ['Título S2 - 05 · Título 2nd Season - 05', 'Temporada 2, episódio 5'],
  ['Título S01E05 · Título 1x05', 'Temporada 1, episódio 5'],
  ['Título - 13v2 · Título E14 · Título Ep17', 'Episódios 13, 14 e 17'],
  ['Specials/Título OVA 01', 'Especial (Season 00)'],
  ['Título NCOP · Título PV · Trailer', 'Extra: revisar ou ignorar']
]

export function SettingsPage() {
  return (
    <section className="page-content">
      <PageHeading page="Configurações" eyebrow="Preferências" title="Configurações" description="Comportamento do aplicativo e formatos reconhecidos." />
      <div className="settings-card">
        <h3>Versão e comportamento</h3>
        <div className="setting-row"><div><strong>Versão do aplicativo</strong><p>KageShelf {APP_VERSION}</p></div><span className="setting-value">Estável</span></div>
        <div className="setting-row"><div><strong>Operações de arquivos</strong><p>Cópias aprovadas são verificadas por SHA-256; a origem é preservada.</p></div><span className="setting-value setting-safe">Cópia verificada</span></div>
        <div className="setting-row"><div><strong>Seguimento de links simbólicos</strong><p>Pastas e arquivos simbólicos são ignorados durante a varredura.</p></div><span className="setting-value">Desativado</span></div>
        <div className="setting-row"><div><strong>Arquivos ignorados</strong><p>Arquivos marcados como “Ignorar” na revisão ficam fora do plano junto com as legendas pareadas.</p></div><span className="setting-value">Por pasta</span></div>
      </div>
      <div className="settings-card">
        <h3>Nomes reconhecidos automaticamente</h3>
        <table className="formats-table">
          <thead><tr><th>Exemplo de nome</th><th>Resultado</th></tr></thead>
          <tbody>{recognizedExamples.map(([name, outcome]) => <tr key={name}><td><code>{name}</code></td><td>{outcome}</td></tr>)}</tbody>
        </table>
        <p className="settings-footnote">Blocos entre colchetes ou parênteses (grupo, resolução, codec, hash) são descartados antes da detecção. Nomes de baixa confiança sempre pedem revisão.</p>
      </div>
    </section>
  )
}

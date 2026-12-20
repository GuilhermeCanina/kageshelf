import { APP_VERSION } from '../lib/format'
import { PageHeader } from '../components/Shell'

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
    <div className="page">
      <div className="page-scroll">
        <PageHeader title="Configurações" />
        <div className="settings">
          <section className="settings-group">
            <h2>Sobre</h2>
            <dl className="props props-wide">
              <dt>Versão</dt><dd>KageShelf {APP_VERSION}</dd>
              <dt>Operação</dt><dd>Copiar mantém a origem intacta. Mover tira os arquivos da origem depois de conferi-los por SHA-256; no mesmo disco, sem duplicar espaço. As duas podem ser revertidas pelo histórico.</dd>
              <dt>Links simbólicos</dt><dd>Ignorados na varredura.</dd>
              <dt>Arquivos ignorados</dt><dd>Lembrados por pasta de origem, junto com as correções manuais.</dd>
            </dl>
          </section>
          <section className="settings-group">
            <h2>Nomes reconhecidos</h2>
            <table className="list formats">
              <thead><tr><th>Exemplo</th><th>Resultado</th></tr></thead>
              <tbody>{recognizedExamples.map(([name, outcome]) => <tr key={name} className="no-select"><td>{name}</td><td>{outcome}</td></tr>)}</tbody>
            </table>
            <p className="hint">Blocos entre colchetes ou parênteses (grupo, resolução, codec, hash) são descartados antes da detecção. Identificações de baixa confiança sempre pedem revisão.</p>
          </section>
        </div>
      </div>
    </div>
  )
}

import { Document, Image, Page, Text, View, renderToBuffer } from '@react-pdf/renderer'
import { P, Row, Section, SignatureBoxes, Table, embedded, s, MUTED, RULE, Bullet } from './theme.js'

/** Documents de l'agence : un en-tête à son nom, puis des blocs simples. Le contenu vient de services/agencyDocs.ts. */
export type Block =
  | { t: 'section'; text: string }
  | { t: 'rows'; rows: Array<[string, string | number | null | undefined]> }
  | { t: 'p'; text: string; small?: boolean; strong?: boolean }
  | { t: 'list'; items: string[] }
  | { t: 'table'; columns: string[]; widths: number[]; rows: string[][] }
  | { t: 'photos'; images: string[]; big?: boolean }
  | { t: 'price'; label: string; value: string; sub?: string }
  | { t: 'signatures'; boxes: Array<{ label: string; name?: string; image?: string | null; hint?: string }> }
  | { t: 'break' }

export interface AgencyDoc {
  title: string
  subtitle?: string
  agency: { name: string; lines: string[] }
  blocks: Block[]
  /** Bandeau en travers des pages (modèle pas encore relu par un professionnel du droit). */
  draft?: string
  footer?: string
}

const FIR = '#17392f'

function Render({ b }: { b: Block }) {
  switch (b.t) {
    case 'section':
      return <Section>{b.text}</Section>
    case 'rows':
      return (
        <View>
          {b.rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => (
            <Row key={k} label={k}>
              {String(v)}
            </Row>
          ))}
        </View>
      )
    case 'p':
      return b.strong ? <Text style={[s.p, { fontWeight: 700, fontSize: 11 }]}>{b.text}</Text> : <P small={b.small}>{b.text}</P>
    case 'list':
      return (
        <View>
          {b.items.map((x, i) => (
            <Bullet key={i}>{x}</Bullet>
          ))}
        </View>
      )
    case 'table':
      return <Table columns={b.columns} widths={b.widths} rows={b.rows} />
    case 'photos': {
      const imgs = b.images.map(embedded).filter((x): x is string => Boolean(x))
      if (!imgs.length) return null
      return (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6, marginBottom: 8 }}>
          {imgs.map((src, i) => (
            <Image key={i} src={src} style={b.big ? { width: '100%', height: 300, objectFit: 'cover' } : { width: '32%', height: 104, objectFit: 'cover' }} />
          ))}
        </View>
      )
    }
    case 'price':
      return (
        <View style={{ backgroundColor: FIR, padding: 14, marginVertical: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }} wrap={false}>
          <View style={{ maxWidth: '60%' }}>
            <Text style={{ color: '#ffffff', fontSize: 11 }}>{b.label}</Text>
            {b.sub ? <Text style={{ color: '#d6e2dc', fontSize: 8.5, marginTop: 4 }}>{b.sub}</Text> : null}
          </View>
          <Text style={{ color: '#ffffff', fontSize: 22, fontWeight: 700 }}>{b.value}</Text>
        </View>
      )
    case 'signatures':
      return <SignatureBoxes boxes={b.boxes} />
    case 'break':
      return <View break />
  }
}

export function renderAgencyPdf(d: AgencyDoc): Promise<Buffer> {
  return renderToBuffer(
    <Document title={d.title} author={d.agency.name} creator="Bailio" language="fr-FR">
      <Page size="A4" style={s.page}>
        {d.draft ? (
          <Text fixed style={{ position: 'absolute', top: 20, left: 54, right: 54, textAlign: 'center', fontSize: 9, fontWeight: 700, color: '#a4272d' }}>
            {d.draft}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: RULE, paddingBottom: 10, marginBottom: 16 }}>
          <Text style={{ fontSize: 13, fontWeight: 700, color: FIR, maxWidth: '45%' }}>{d.agency.name}</Text>
          <View style={{ maxWidth: '52%' }}>
            {d.agency.lines.map((l, i) => (
              <Text key={i} style={{ fontSize: 7.8, color: MUTED, textAlign: 'right', lineHeight: 1.4 }}>
                {l}
              </Text>
            ))}
          </View>
        </View>
        <Text style={{ fontSize: 19, fontWeight: 700 }}>{d.title}</Text>
        {d.subtitle ? <Text style={{ fontSize: 10.5, color: MUTED, marginTop: 5, marginBottom: 4 }}>{d.subtitle}</Text> : null}
        {d.blocks.map((b, i) => (
          <Render key={i} b={b} />
        ))}
        <View style={s.footer} fixed>
          <Text style={{ maxWidth: '78%' }}>{d.footer ?? d.agency.name}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>,
  )
}

import { Fragment } from 'react'

export function DataSourceAttribution({ source }: { source: string }) {
  if (source.toLowerCase() === 'coingecko') {
    return (
      <span>
        Data provided by{' '}
        <a
          className="source-attribution-link"
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noopener noreferrer"
        >
          CoinGecko
        </a>
      </span>
    )
  }

  return <span>Source: {source}</span>
}

export function SourceReferences({ references }: { references: string[] }) {
  return (
    <>
      {references.map((reference, index) => {
        const [source, ...details] = reference.split(':')
        return (
          <Fragment key={`${reference}-${index}`}>
            {index > 0 ? ', ' : ''}
            <DataSourceAttribution source={source ?? reference} />
            {details.length > 0 ? `: ${details.join(':')}` : ''}
          </Fragment>
        )
      })}
    </>
  )
}

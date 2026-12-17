// A game's cover at the top of a Home card: the image, or a lettered tile
// when there is no cover yet (SPEC: no blank placeholders).
export function CoverArt({ title, url }: { title: string; url: string | null }) {
  return (
    <div className="hero-art">
      {url === null ? (
        <span className="hero-art-letter" aria-hidden="true">
          {title.trim().charAt(0).toUpperCase()}
        </span>
      ) : (
        <img className="hero-art-img" src={url} alt={`${title} cover art`} />
      )}
    </div>
  )
}

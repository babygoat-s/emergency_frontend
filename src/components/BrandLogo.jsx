import logo from '../illinggu-logo.png'

export default function BrandLogo({ decorative = false }) {
  return (
    <span className="brand-logo">
      <img src={logo} alt={decorative ? '' : '일링구'} width="1672" height="941" />
    </span>
  )
}

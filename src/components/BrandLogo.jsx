import logo from '../illinggu-logo.png'

export default function BrandLogo({ decorative = false }) {
  return (
    <span className="brand-logo">
      <img src={logo} alt={decorative ? '' : '일링구'} width="760" height="243" />
    </span>
  )
}

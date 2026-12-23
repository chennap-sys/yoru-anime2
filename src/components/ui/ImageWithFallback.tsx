'use client'
import { useState } from 'react'
import Image from 'next/image'

interface ImageWithFallbackProps { src: string | null | undefined; alt: string; className?: string; fill?: boolean; width?: number; height?: number }
export function ImageWithFallback({ src, alt, className, fill, width, height }: ImageWithFallbackProps) {
  const [error, setError] = useState(false)
  if (!src || error) return <div className={`bg-yoru-surface flex items-center justify-center ${className}`} aria-label={alt}><span className="text-white/20 text-2xl">🌙</span></div>
  if (fill) return <Image src={src} alt={alt} fill className={className} onError={() => setError(true)} />
  return <Image src={src} alt={alt} width={width ?? 300} height={height ?? 450} className={className} onError={() => setError(true)} />
}

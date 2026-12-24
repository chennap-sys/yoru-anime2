// Feature: yoru-anime-platform
// Task 18.1 — VF source configuration and feature flag
// Unit tests for env parsing/validation of the VF pipeline configuration
// Validates: Requirements 19.1, 19.2, 19.12

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  isVfSourcesEnabled,
  getProviderBaseUrl,
  getFallbackBaseUrl,
  getLanguagePreference,
  getIngestionMode,
  DEFAULT_VF_LANGUAGE_PREFERENCE,
  DEFAULT_VF_INGESTION_MODE,
} from '@/lib/vfsources/config'

const VF_ENV_KEYS = [
  'VF_SOURCES_ENABLED',
  'VF_PROVIDER_BASE_URL',
  'VF_PROVIDER_FALLBACK_BASE_URL',
  'VF_LANGUAGE_PREFERENCE',
  'VF_INGESTION_MODE',
] as const

const originalValues = new Map<string, string | undefined>()

beforeEach(() => {
  for (const key of VF_ENV_KEYS) {
    originalValues.set(key, process.env[key])
    delete process.env[key]
  }
})

afterEach(() => {
  for (const key of VF_ENV_KEYS) {
    const value = originalValues.get(key)
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

describe('VF feature flag — fails closed (Requirement 19.2)', () => {
  it('defaults to false when the variable is unset', () => {
    expect(isVfSourcesEnabled()).toBe(false)
  })

  it.each(['true', 'TRUE', 'True', '1', 'yes', 'ON'])(
    'parses %s (case-insensitive truthy) as enabled',
    value => {
      process.env.VF_SOURCES_ENABLED = value
      expect(isVfSourcesEnabled()).toBe(true)
    }
  )

  it.each(['', 'false', 'FALSE', '0', 'no', 'off', 'garbage', ' enabled'])(
    'parses %r as disabled',
    value => {
      process.env.VF_SOURCES_ENABLED = value
      expect(isVfSourcesEnabled()).toBe(false)
    }
  )
})

describe('Provider base URLs — absolute http(s) only (Requirement 19.1)', () => {
  it('returns null for both URLs when unset', () => {
    expect(getProviderBaseUrl()).toBeNull()
    expect(getFallbackBaseUrl()).toBeNull()
  })

  it('returns the trimmed absolute http(s) URL when set', () => {
    process.env.VF_PROVIDER_BASE_URL = '  https://zero-mapper.internal  '
    process.env.VF_PROVIDER_FALLBACK_BASE_URL = 'http://animesama-api.internal/'
    expect(getProviderBaseUrl()).toBe('https://zero-mapper.internal')
    expect(getFallbackBaseUrl()).toBe('http://animesama-api.internal/')
  })

  it.each([
    'ftp://provider.internal',
    'zero-mapper.internal',
    'not a url',
    '//provider.internal',
  ])('rejects invalid Provider URL %s', value => {
    process.env.VF_PROVIDER_BASE_URL = value
    process.env.VF_PROVIDER_FALLBACK_BASE_URL = value
    expect(getProviderBaseUrl()).toBeNull()
    expect(getFallbackBaseUrl()).toBeNull()
  })
})

describe('Language preference and ingestion mode — restricted domains', () => {
  it('falls back to the documented defaults when unset or invalid', () => {
    expect(getLanguagePreference()).toBe(DEFAULT_VF_LANGUAGE_PREFERENCE)
    expect(getIngestionMode()).toBe(DEFAULT_VF_INGESTION_MODE)

    process.env.VF_LANGUAGE_PREFERENCE = 'english'
    process.env.VF_INGESTION_MODE = 'direct'
    expect(getLanguagePreference()).toBe('vostfr')
    expect(getIngestionMode()).toBe('iframe')
  })

  it('accepts only the vf | vostfr and iframe | streams values', () => {
    process.env.VF_LANGUAGE_PREFERENCE = 'VF'
    expect(getLanguagePreference()).toBe('vf')

    process.env.VF_LANGUAGE_PREFERENCE = 'vostfr'
    expect(getLanguagePreference()).toBe('vostfr')

    process.env.VF_INGESTION_MODE = 'streams'
    expect(getIngestionMode()).toBe('streams')

    process.env.VF_INGESTION_MODE = 'IFRAME'
    expect(getIngestionMode()).toBe('iframe')
  })
})

describe('Configuration reads process.env at call time', () => {
  it('reflects environment changes made after module load', () => {
    expect(isVfSourcesEnabled()).toBe(false)
    process.env.VF_SOURCES_ENABLED = 'true'
    expect(isVfSourcesEnabled()).toBe(true)

    expect(getProviderBaseUrl()).toBeNull()
    process.env.VF_PROVIDER_BASE_URL = 'https://zero-mapper.internal'
    expect(getProviderBaseUrl()).toBe('https://zero-mapper.internal')

    expect(getIngestionMode()).toBe('iframe')
    process.env.VF_INGESTION_MODE = 'streams'
    expect(getIngestionMode()).toBe('streams')
  })
})

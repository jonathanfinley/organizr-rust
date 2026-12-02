// The homepage item GeoMetrikks: its card and the page of its settings. PHP Organizr has
// no such item (D-215).

import type { HomepageItemForm } from '../../model';

export const GEOMETRIKKS: HomepageItemForm = {
  id: 'geometrikks',
  name: 'GeoMetrikks',
  image: 'plugins/images/tabs/geometrikks.png',
  category: 'Monitor',
  enabledKey: 'homepageGeoMetrikksEnabled',
  page: {
    id: 'homepage-geometrikks',
    title: 'GeoMetrikks',
    sections: [
      {
        id: 'enable',
        title: 'Enable',
        entries: [
          { key: 'homepageGeoMetrikksEnabled', kind: 'switch', label: 'Enable' },
          {
            key: 'homepageGeoMetrikksAuth',
            kind: 'select',
            label: 'Minimum Authentication',
            source: 'groups',
          },
        ],
      },
      {
        id: 'connection',
        title: 'Connection',
        entries: [
          {
            key: 'geoMetrikksURL',
            kind: 'text',
            label: 'URL',
            help: 'Please make sure to use local IP address and port - You also may use local dns name too.',
            placeholder: 'http(s)://hostname:port',
          },
          {
            key: 'geoMetrikksApiKey',
            kind: 'secret',
            label: 'API Key',
            help: "A Read API key from GeoMetrikks' Settings › API keys",
          },
          {
            key: 'geoMetrikksDisableCertCheck',
            kind: 'switch',
            label: 'Disable Certificate Check',
          },
          {
            key: 'geoMetrikksUseCustomCertificate',
            kind: 'switch',
            label: 'Use Custom Certificate',
          },
          {
            kind: 'button',
            label: 'Test Connection',
            help: 'Remember! Please save before using the test button!',
            text: 'Test Connection',
            action: { kind: 'test', path: 'test/geometrikks', method: 'POST' },
          },
        ],
      },
      {
        id: 'sections',
        title: 'Sections',
        entries: [
          { key: 'homepageGeoMetrikksTraffic', kind: 'switch', label: 'Traffic Overview' },
          { key: 'homepageGeoMetrikksStatus', kind: 'switch', label: 'HTTP Status Codes' },
          {
            key: 'homepageGeoMetrikksPerformance',
            kind: 'switch',
            label: 'Performance & Bandwidth',
          },
          { key: 'homepageGeoMetrikksOrigin', kind: 'switch', label: 'Traffic Origin' },
          { key: 'homepageGeoMetrikksInstances', kind: 'switch', label: 'Instances' },
          { key: 'homepageGeoMetrikksIngestion', kind: 'switch', label: 'Ingestion' },
          { key: 'homepageGeoMetrikksCrowdsec', kind: 'switch', label: 'CrowdSec' },
        ],
      },
      {
        id: 'options',
        title: 'Options',
        entries: [
          {
            key: 'homepageGeoMetrikksWindow',
            kind: 'select',
            label: 'Window',
            help: 'The period that the numbers are taken from',
            choices: [
              { label: 'Last Hour', value: '1h' },
              { label: 'Last 24 Hours', value: '24h' },
              { label: 'Last 7 Days', value: '7d' },
              { label: 'Last 30 Days', value: '30d' },
            ],
          },
          {
            key: 'homepageGeoMetrikksRefresh',
            kind: 'select',
            label: 'Refresh Seconds',
            choices: [
              { label: '30 [30 Seconds]', value: '30000' },
              { label: '60 [1 Minute]', value: '60000' },
              { label: '300 [5 Minutes]', value: '300000' },
              { label: '600 [10 Minutes]', value: '600000' },
              { label: '900 [15 Minutes]', value: '900000' },
              { label: '1800 [30 Minutes]', value: '1800000' },
              { label: '3600 [1 Hour]', value: '3600000' },
            ],
          },
          {
            key: 'homepageGeoMetrikksHeader',
            kind: 'text',
            label: 'Title',
            help: 'Sets the title of this homepage module',
          },
          {
            key: 'homepageGeoMetrikksHeaderToggle',
            kind: 'switch',
            label: 'Toggle Title',
            help: 'Shows/hides the title of this homepage module',
          },
        ],
      },
    ],
  },
};

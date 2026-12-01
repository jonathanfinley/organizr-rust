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
            help: 'The API key of GeoMetrikks. It is sent as a bearer token.',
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
        ],
      },
      {
        id: 'options',
        title: 'Options',
        entries: [
          {
            key: 'homepageGeoMetrikksWindow',
            kind: 'select',
            label: 'Time Window',
            help: 'The period that the numbers are taken from',
            choices: [
              { label: 'Last Hour', value: '1h' },
              { label: 'Last 24 Hours', value: '24h' },
              { label: 'Last 7 Days', value: '7d' },
              { label: 'Last 30 Days', value: '30d' },
            ],
          },
          { key: 'homepageGeoMetrikksTraffic', kind: 'switch', label: 'Show Traffic' },
          { key: 'homepageGeoMetrikksStatus', kind: 'switch', label: 'Show Status' },
          { key: 'homepageGeoMetrikksPerformance', kind: 'switch', label: 'Show Performance' },
          { key: 'homepageGeoMetrikksOrigin', kind: 'switch', label: 'Show Traffic Origin' },
          {
            key: 'homepageGeoMetrikksRefresh',
            kind: 'select',
            label: 'Refresh Seconds',
            choices: [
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

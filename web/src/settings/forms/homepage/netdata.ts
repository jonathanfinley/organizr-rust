// The homepage item Netdata: its card and the page of its settings.

import type { HomepageItemForm, Section } from '../../model';

/** The settings of one chart slot, 1 to 7. */
function chartSection(n: number): Section {
  const p = `netdata${n}`;
  return {
    id: `chart-${n}`,
    title: `Chart ${n}`,
    entries: [
      { key: `${p}Enabled`, kind: 'switch', label: 'Enable' },
      { key: `${p}Title`, kind: 'text', label: 'Title', help: 'Title for the netdata graph' },
      {
        key: `${p}Data`,
        kind: 'select',
        label: 'Data',
        choices: [
          { label: 'Choose…', value: '' },
          { label: 'Disk Read', value: 'disk-read' },
          { label: 'Disk Write', value: 'disk-write' },
          { label: 'CPU', value: 'cpu' },
          { label: 'Network Inbound', value: 'net-in' },
          { label: 'Network Outbound', value: 'net-out' },
          { label: 'Used RAM', value: 'ram-used' },
          { label: 'Used Swap', value: 'swap-used' },
          { label: 'Disk space used', value: 'disk-used' },
          { label: 'Disk space available', value: 'disk-avail' },
          { label: 'Pick from Netdata', value: 'context' },
          { label: 'Custom', value: 'custom' },
        ],
      },
      {
        key: `${p}Context`,
        kind: 'select-or-type',
        label: 'Context',
        help: 'Used when Data is Pick from Netdata, for example system.load',
        source: 'netdata-contexts',
      },
      {
        key: `${p}Dimensions`,
        kind: 'text',
        label: 'Dimensions',
        help: 'Leave empty for all, for example used|buffers',
      },
      {
        key: `${p}Instance`,
        kind: 'text',
        label: 'Mount or interface',
        help: 'For disk space a mount point such as /mnt/user (empty = /); for network and disk a name such as eth0 or sda (empty = all)',
      },
      {
        key: `${p}Chart`,
        kind: 'select',
        label: 'Display',
        choices: [
          { label: 'Ring', value: 'easypiechart' },
          { label: 'Gauge', value: 'gauge' },
          { label: 'Number', value: 'number' },
        ],
      },
      {
        key: `${p}ColorMode`,
        kind: 'select',
        label: 'Color',
        help: 'Automatic uses the Fixed color when one is set, and colors by value when none is',
        choices: [
          { label: 'Automatic', value: '' },
          { label: 'By value', value: 'value' },
          { label: 'Fixed', value: 'fixed' },
        ],
      },
      {
        key: `${p}Colour`,
        kind: 'color',
        label: 'Fixed color',
        bareHex: true,
        placeholder: 'Empty = colors by value',
      },
      {
        key: `${p}Warning`,
        kind: 'number',
        label: 'Warning',
        help: 'Percent of the ring, default 70',
      },
      {
        key: `${p}Critical`,
        kind: 'number',
        label: 'Critical',
        help: 'Percent of the ring, default 90',
      },
      {
        key: `${p}Max`,
        kind: 'number',
        label: 'Max',
        help: "In Netdata's own unit, for example KiB/s or kilobits/s. Leave empty to use the highest value of the last 9 minutes",
      },
      {
        key: `${p}Size`,
        kind: 'select',
        label: 'Size',
        choices: [
          { label: 'Large', value: 'lg' },
          { label: 'Medium', value: 'md' },
          { label: 'Small', value: 'sm' },
        ],
      },
      { key: `${p}lg`, kind: 'switch', label: 'Show on large screens' },
      { key: `${p}md`, kind: 'switch', label: 'Show on medium screens' },
      { key: `${p}sm`, kind: 'switch', label: 'Show on small screens' },
    ],
  };
}

export const NETDATA: HomepageItemForm = {
  id: 'netdata',
  name: 'Netdata',
  image: 'plugins/images/tabs/netdata.png',
  category: 'Monitor',
  enabledKey: 'homepageNetdataEnabled',
  page: {
    id: 'homepage-netdata',
    title: 'Netdata',
    sections: [
      {
        id: 'enable',
        title: 'Enable',
        entries: [
          { key: 'homepageNetdataEnabled', kind: 'switch', label: 'Enable' },
          {
            key: 'homepageNetdataAuth',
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
            key: 'netdataURL',
            kind: 'text',
            label: 'URL',
            help: 'Please make sure to use local IP address and port - You also may use local dns name too.',
            placeholder: 'http(s)://hostname:port',
          },
          {
            key: 'netdataToken',
            kind: 'secret',
            label: 'Token',
            help: 'Only needed when Netdata asks for a token. It is sent only to the URL above.',
          },
          { key: 'netdataDisableCertCheck', kind: 'switch', label: 'Disable Certificate Check' },
          { key: 'netdataUseCustomCertificate', kind: 'switch', label: 'Use Custom Certificate' },
        ],
      },
      ...Array.from({ length: 7 }, (_, index) => chartSection(index + 1)),
      {
        id: 'custom-data',
        title: 'Custom data',
        entries: [
          {
            kind: 'notice',
            tone: 'info',
            title: 'Custom data',
            body: 'This is where you can define custom data sources for your netdata charts. To use a custom source, you need to select "Custom" in the data field for the chart. Add an entry to the JSON below, where the key is the chart number, for example {"1": {"url": "/api/v1/data?chart=system.ram&format=array", "value": "result,0", "units": "%", "max": 100}}. url (required): the netdata API endpoint, appended to your netdata URL. value (required): comma-separated keys that select the value from the netdata response. units: the units of the chart, % by default. max: the maximum possible value, 100 by default. mutator: simple operations on the result (+, -, /, *), comma-separated, for example /1000. netdata: another netdata instance to read the data from, in the format http://IP:PORT.',
            wide: true,
          },
          {
            key: 'netdataCustom',
            kind: 'code',
            label: 'Custom definitions',
            wide: true,
            language: 'json',
          },
        ],
      },
      {
        id: 'options',
        title: 'Options',
        entries: [
          {
            key: 'homepageNetdataRefresh',
            kind: 'select',
            label: 'Refresh Seconds',
            choices: [
              { label: '2.5', value: '2500' },
              { label: '5', value: '5000' },
              { label: '10', value: '10000' },
              { label: '15', value: '15000' },
              { label: '30', value: '30000' },
              { label: '60 [1 Minute]', value: '60000' },
              { label: '300 [5 Minutes]', value: '300000' },
              { label: '600 [10 Minutes]', value: '600000' },
              { label: '900 [15 Minutes]', value: '900000' },
              { label: '1800 [30 Minutes]', value: '1800000' },
              { label: '3600 [1 Hour]', value: '3600000' },
            ],
          },
        ],
      },
    ],
  },
};

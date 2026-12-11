// The shop: settings that are not a product. Products are added in the admin (/admin/shop/).
// Empty values stay off the page, so nothing unconfirmed is shown.
export const shop = {
  /** Countries an order can be sent to (Stripe asks for the address). */
  countries: ['NL', 'BE', 'DE'],
  /**
   * What sending an order costs, in cents, as one amount per order. `null` while it is not decided:
   * then the checkout adds nothing for sending and the shop says nothing about it.
   */
  shipping: null as number | null,
  /** A line under the buy button, for example "Printed to order, sent within a week". Empty: no line. */
  delivery: '',
  /** The most pieces of one product in one order. */
  most: 10,
};

// Example products, for showing the shop around while there are no real ones: in the demo behind
// the "Go in" button, and on a try-out server on this machine. They cannot be bought.
export const SAMPLES = [
  {
    id: 'sample-aw-tee',
    slug: 'afterworkz-t-shirt',
    name: 'Afterworkz T-shirt',
    price: 3000,
    description: 'The Afterworkz wordmark on the chest. An example product, to show what the shop looks like.',
    details: 'Heavy cotton\nRegular fit\nPrinted to order',
    sizes: ['S', 'M', 'L', 'XL'],
    pictures: ['shop/sample-aw-tee', 'shop/sample-aw-tee-back'],
    status: 'on',
  },
  {
    id: 'sample-mz-sweater',
    slug: 'mode-zero-sweater',
    name: 'Mode Zero sweater',
    price: 5500,
    description: 'The Ø in red on a black sweater. An example product, to show what the shop looks like.',
    details: 'Brushed fleece inside\nRelaxed fit\nPrinted to order',
    sizes: ['S', 'M', 'L', 'XL'],
    pictures: ['shop/sample-mz-sweater'],
    status: 'on',
  },
  {
    id: 'sample-dou-tee',
    slug: 'douceur-t-shirt',
    name: 'Douceur T-shirt',
    price: 3000,
    description: 'Douceur, in ink on an off-white shirt. An example product, to show what the shop looks like.',
    details: 'Heavy cotton\nRegular fit\nPrinted to order',
    sizes: ['S', 'M', 'L', 'XL'],
    pictures: ['shop/sample-dou-tee'],
    status: 'soon',
  },
] as const;

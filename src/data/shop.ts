// The shop: settings that are not a product. Products are added in the admin (/admin/shop/).
// Empty values stay off the page, so nothing unconfirmed is shown.
export const shop = {
  /**
   * Countries an order can be sent to. Empty: worldwide (Jurgen, 12 December 2026: "we ship
   * worldwide"). The buyer picks the country first on the checkout page, then gives the address.
   */
  countries: [] as string[],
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

// Example products: the shop shows them while there are no real ones (Jurgen, 11 December 2026:
// "put some example product so we can see how it is"). On 12 December he asked to treat them as
// real products all the way through the checkout, so they can be paid for like any other: with
// Stripe live that is real money for a product that does not exist. Stripe's page names each as
// "(example product)". The first real product that is put on the shop in the admin takes their
// place; to show an empty shop instead, empty this list.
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
    id: 'sample-mz-hoodie',
    slug: 'mode-zero-hoodie',
    name: 'Mode Zero hoodie',
    price: 5500,
    description: 'The Ø in red on a black hoodie. An example product, to show what the shop looks like.',
    details: 'Brushed fleece inside\nRelaxed fit\nPrinted to order',
    sizes: ['S', 'M', 'L', 'XL'],
    pictures: ['shop/sample-mz-hoodie'],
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

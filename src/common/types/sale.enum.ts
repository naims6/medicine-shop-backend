export enum PaymentMethod {
  CASH = 'Cash',
  CARD = 'Card',
  MOBILE = 'Mobile',
  OWING = 'Owing',
}

export enum DueStatus {
  CLEARED = 'cleared',
  PARTIALLY_PAID = 'partially_paid',
  UNPAID = 'unpaid',
}

export enum SaleStatus {
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export enum DiscountType {
  PERCENTAGE = 'percentage',
  FIXED = 'fixed',
}

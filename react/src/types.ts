export interface Category {
  transactionCategoryId: number
  name: string
  parentId: number | null
}

export interface Transaction {
  id: string
  transactionDate: string
  transactionCategoryId: number
  amount: number
  additionalNote: string
}

export interface Page<T> {
  result: T[]
  totalCount: number
}

export interface Budget {
  id: number
  name: string
  startDate: string
  endDate: string
  budgetType: number
  isInUse: boolean
}

export interface BudgetItem {
  id: number
  transactionCategoryId: number
  transactionCategoryName: string
  limitAmount: number
  spentAmount: number
  progress: number
}

export interface ReportItem {
  name: string
  amount: number
}

export interface ChartData {
  categories: string[]
  series: { name: string; data: (number | null)[] }[]
}

export function categoryName(categories: Category[], id: number): string {
  const category = categories.find((item) => item.transactionCategoryId === id)
  if (!category) return `Unknown category (${id})`
  const parent = categories.find((item) => item.transactionCategoryId === category.parentId)
  return parent ? `${parent.name}, ${category.name}` : category.name
}

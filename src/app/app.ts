import { Component, signal, effect, inject, computed } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ApiService, LocationSuggestion, PriceSummaryRow, PropertyListing, ScrapeResponse } from './api.service';
import { debounceTime, distinctUntilChanged, Subject, switchMap } from 'rxjs';

@Component({
  selector: 'app-root',
  imports: [DecimalPipe],
  templateUrl: './app.html',
  styleUrl: './app.css',
  providers: [DecimalPipe]
})
export class App {
  private readonly apiService = inject(ApiService);

  // Core State Signals
  readonly searchQuery = signal('');
  readonly suggestions = signal<LocationSuggestion[]>([]);
  readonly loading = signal(false);
  readonly errorMsg = signal<string | null>(null);
  readonly data = signal<ScrapeResponse | null>(null);
  
  // Tab State
  readonly activeTab = signal<'listings' | 'charts' | 'roi' | 'compare'>('listings');

  // Pinned Data for Comparison
  readonly pinnedData = signal<ScrapeResponse | null>(null);

  // Listings Filtering & Sorting State
  readonly searchListingsQuery = signal('');
  readonly selectedSegmentFilter = signal('All');
  readonly selectedFurnishingFilter = signal('All');
  readonly sortColumn = signal<string>('');
  readonly sortDirection = signal<'asc' | 'desc'>('asc');

  // ROI Calculator State
  readonly roiSelectedSegment = signal('2BR');
  readonly roiCustomRent = signal<number | null>(null);
  readonly roiPurchasePrice = signal<number>(550000);
  readonly roiDownpaymentPct = signal<number>(10);
  readonly roiInterestRate = signal<number>(4.2);
  readonly roiLoanTenure = signal<number>(30);
  readonly roiMonthlyExpenses = signal<number>(350);

  // Autocomplete suggestion Subject for debouncing
  private readonly suggestSubject = new Subject<string>();

  constructor() {
    // Setup autocomplete debouncing
    this.suggestSubject.pipe(
      debounceTime(200),
      distinctUntilChanged(),
      switchMap(query => {
        if (query.trim().length < 2) {
          return Promise.resolve([]);
        }
        return this.apiService.getSuggestions(query);
      })
    ).subscribe(results => {
      this.suggestions.set(results);
    });

    // Auto-update ROI assumed rent when active dataset changes or segment changes
    effect(() => {
      const activeData = this.data();
      const segment = this.roiSelectedSegment();
      if (activeData) {
        const segData = activeData.summary.find(s => s.segment === segment);
        if (segData) {
          this.roiCustomRent.set(segData.fairPrice);
        } else {
          this.roiCustomRent.set(1500); // fallback
        }
      }
    });
  }

  // Handle Autocomplete Text Inputs
  onSearchInput(event: Event) {
    const input = event.target as HTMLInputElement;
    this.searchQuery.set(input.value);
    this.suggestSubject.next(input.value);
  }

  // Keyboard navigation for search bar
  onSearchKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      this.triggerSearch();
    }
  }

  // Select item from suggestions list
  selectSuggestion(sug: LocationSuggestion) {
    this.searchQuery.set(sug.name);
    this.suggestions.set([]);
    this.triggerSearch();
  }

  // Run the Scraper API
  triggerSearch() {
    const query = this.searchQuery().trim();
    if (!query) {
      this.errorMsg.set('Please enter a location name or URL.');
      return;
    }

    this.loading.set(true);
    this.errorMsg.set(null);
    this.suggestions.set([]);

    this.apiService.scrapeArea(query).subscribe({
      next: (response) => {
        this.data.set(response);
        this.loading.set(false);
        
        // Auto-select standard unit segment for ROI if available
        if (response.summary && response.summary.length > 0) {
          // Prefer 2BR or 3BR or whatever is first
          const options = response.summary.map(s => s.segment);
          if (options.includes('2BR')) {
            this.roiSelectedSegment.set('2BR');
          } else if (options.includes('1BR')) {
            this.roiSelectedSegment.set('1BR');
          } else {
            this.roiSelectedSegment.set(options[0]);
          }
        }
      },
      error: (err) => {
        console.error(err);
        this.errorMsg.set(err.error?.error || 'Failed to extract data. Please verify the URL or try again later.');
        this.loading.set(false);
      }
    });
  }

  // Overall Statistics computed from summary
  getOverallAveragePrice(): number {
    const listings = this.data()?.listings || [];
    if (listings.length === 0) return 0;
    const sum = listings.reduce((acc, curr) => acc + curr.priceMonthly, 0);
    return Math.round(sum / listings.length);
  }

  getOverallMedianPrice(): number {
    const listings = this.data()?.listings || [];
    if (listings.length === 0) return 0;
    const prices = listings.map(l => l.priceMonthly).sort((a, b) => a - b);
    const mid = Math.floor(prices.length / 2);
    return prices.length % 2 !== 0 ? prices[mid] : Math.round((prices[mid - 1] + prices[mid]) / 2);
  }

  getOverallFairPrice(): number {
    const listings = this.data()?.listings || [];
    if (listings.length === 0) return 0;
    const prices = listings.map(l => l.priceMonthly).sort((a, b) => a - b);
    if (prices.length >= 6) {
      const trim = Math.floor(prices.length * 0.1) || 1;
      const trimmed = prices.slice(trim, prices.length - trim);
      return Math.round(trimmed.reduce((a, b) => a + b, 0) / trimmed.length);
    }
    return this.getOverallMedianPrice();
  }

  // Filter & Sort listings for the listings table
  getFilteredListings(): PropertyListing[] {
    const response = this.data();
    if (!response) return [];

    let result = [...response.listings];

    // Filter by segment
    const segment = this.selectedSegmentFilter();
    if (segment !== 'All') {
      result = result.filter(item => {
        if (segment === 'Room') {
          return item.originalType === 'ROOM';
        }
        if (segment === 'Studio') return item.bedrooms === 0 && item.originalType !== 'ROOM';
        if (segment === '1BR') return item.bedrooms === 1 && item.originalType !== 'ROOM';
        if (segment === '2BR') return item.bedrooms === 2 && item.originalType !== 'ROOM';
        if (segment === '3BR') return item.bedrooms === 3 && item.originalType !== 'ROOM';
        if (segment === '4+BR') return item.bedrooms >= 4 && item.originalType !== 'ROOM';
        return true;
      });
    }

    // Filter by furnishing
    const furnish = this.selectedFurnishingFilter();
    if (furnish !== 'All') {
      result = result.filter(item => item.furnishing === furnish);
    }

    // Filter by text search
    const textQuery = this.searchListingsQuery().toLowerCase().trim();
    if (textQuery) {
      result = result.filter(item => 
        item.title.toLowerCase().includes(textQuery) || 
        item.location.toLowerCase().includes(textQuery)
      );
    }

    // Sort column
    const col = this.sortColumn();
    if (col) {
      const dir = this.sortDirection() === 'asc' ? 1 : -1;
      result.sort((a: any, b: any) => {
        if (a[col] < b[col]) return -1 * dir;
        if (a[col] > b[col]) return 1 * dir;
        return 0;
      });
    }

    return result;
  }

  // Handle filter changes
  onSegmentFilterChange(event: Event) {
    const val = (event.target as HTMLSelectElement).value;
    this.selectedSegmentFilter.set(val);
  }

  onFurnishingFilterChange(event: Event) {
    const val = (event.target as HTMLSelectElement).value;
    this.selectedFurnishingFilter.set(val);
  }

  onListingsSearch(event: Event) {
    const val = (event.target as HTMLInputElement).value;
    this.searchListingsQuery.set(val);
  }

  // Sort Table Columns
  toggleSort(column: string) {
    if (this.sortColumn() === column) {
      this.sortDirection.update(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortColumn.set(column);
      this.sortDirection.set('asc');
    }
  }

  // Visual Styling helpers
  getFurnishClass(furnishing: string): string {
    if (furnishing === 'Fully Furnished') return 'furnish-full';
    if (furnishing === 'Partially Furnished') return 'furnish-partial';
    return 'furnish-none';
  }

  // Download Excel Report
  downloadExcel() {
    const activeData = this.data();
    if (!activeData) return;

    this.apiService.exportToExcel(activeData.areaName, activeData.summary, activeData.listings)
      .subscribe({
        next: (blob) => {
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          const cleanName = activeData.areaName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
          const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
          a.download = `SPEEDHOME_${cleanName}_${dateStr}.xlsx`;
          document.body.appendChild(a);
          a.click();
          window.URL.revokeObjectURL(url);
          document.body.removeChild(a);
        },
        error: (err) => {
          console.error('Failed to download Excel:', err);
          alert('Failed to download Excel file. Please try again.');
        }
      });
  }

  // Comparison Logic
  isPinned(): boolean {
    const cur = this.data();
    const pin = this.pinnedData();
    return pin !== null && cur !== null && pin.url === cur.url;
  }

  pinCurrentData() {
    const active = this.data();
    if (active) {
      this.pinnedData.set(active);
    }
  }

  clearPinnedData() {
    this.pinnedData.set(null);
  }

  getSegmentSummary(resp: ScrapeResponse | null, segment: string): PriceSummaryRow | null {
    if (!resp) return null;
    return resp.summary.find(s => s.segment === segment) || null;
  }

  // Dynamic SVG Bar Width percentage scaler
  getBarWidthPercentage(price: number): number {
    const summary = this.data()?.summary || [];
    if (summary.length === 0) return 0;
    const maxVal = Math.max(...summary.map(s => s.averagePrice), ...this.getFurnishingAverages().map(f => f.averagePrice));
    return maxVal > 0 ? (price / maxVal) * 100 : 0;
  }

  // Calculations for Furnishing Averages (dynamic charts)
  getFurnishingAverages(): { name: string; count: number; averagePrice: number }[] {
    const listings = this.data()?.listings || [];
    if (listings.length === 0) return [];

    const result = [
      { name: 'Fully Furnished', count: 0, sum: 0 },
      { name: 'Partially Furnished', count: 0, sum: 0 },
      { name: 'Unfurnished', count: 0, sum: 0 }
    ];

    listings.forEach(l => {
      const match = result.find(r => r.name === l.furnishing);
      if (match) {
        match.count++;
        match.sum += l.priceMonthly;
      }
    });

    return result
      .filter(r => r.count > 0)
      .map(r => ({
        name: r.name,
        count: r.count,
        averagePrice: r.sum / r.count
      }));
  }

  // ROI Calculator Methods
  roiAssumedRent(): number {
    return this.roiCustomRent() || 1500;
  }

  onRoiSegmentChange(event: Event) {
    const val = (event.target as HTMLSelectElement).value;
    this.roiSelectedSegment.set(val);
    const active = this.data();
    if (active) {
      const segData = active.summary.find(s => s.segment === val);
      if (segData) {
        this.roiCustomRent.set(segData.fairPrice);
      }
    }
  }

  onRoiRentChange(event: Event) {
    const val = +(event.target as HTMLInputElement).value;
    this.roiCustomRent.set(val);
  }

  onRoiInput(event: Event, key: 'purchase' | 'downpayment' | 'interest' | 'tenure' | 'expenses') {
    const val = +(event.target as HTMLInputElement).value;
    if (key === 'purchase') this.roiPurchasePrice.set(val);
    else if (key === 'downpayment') this.roiDownpaymentPct.set(val);
    else if (key === 'interest') this.roiInterestRate.set(val);
    else if (key === 'tenure') this.roiLoanTenure.set(val);
    else if (key === 'expenses') this.roiMonthlyExpenses.set(val);
  }

  // ROI Yield Outputs
  getGrossYield(): number {
    const rent = this.roiAssumedRent();
    const purchase = this.roiPurchasePrice();
    if (purchase <= 0) return 0;
    return ((rent * 12) / purchase) * 100;
  }

  getNetYield(): number {
    const rent = this.roiAssumedRent();
    const purchase = this.roiPurchasePrice();
    const expenses = this.roiMonthlyExpenses();
    if (purchase <= 0) return 0;
    const netAnnualRent = (rent * 12) - (expenses * 12);
    return (netAnnualRent / purchase) * 100;
  }

  getMonthlyMortgage(): number {
    const purchase = this.roiPurchasePrice();
    const downpayment = purchase * (this.roiDownpaymentPct() / 100);
    const loanAmount = purchase - downpayment;
    
    const annualRate = this.roiInterestRate();
    if (annualRate <= 0) {
      return loanAmount / (this.roiLoanTenure() * 12 || 1);
    }
    
    const monthlyRate = annualRate / 100 / 12;
    const totalPayments = this.roiLoanTenure() * 12;

    if (totalPayments <= 0) return 0;

    // Standard Amortization Formula: P * (r * (1 + r)^n) / ((1 + r)^n - 1)
    const factor = Math.pow(1 + monthlyRate, totalPayments);
    const payment = loanAmount * (monthlyRate * factor) / (factor - 1);
    
    return isNaN(payment) || !isFinite(payment) ? 0 : payment;
  }

  getNetCashFlow(): number {
    const rent = this.roiAssumedRent();
    const mortgage = this.getMonthlyMortgage();
    const expenses = this.roiMonthlyExpenses();
    return rent - mortgage - expenses;
  }
}

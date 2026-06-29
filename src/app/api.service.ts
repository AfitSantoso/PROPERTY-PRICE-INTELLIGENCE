import { Injectable, inject } from '@angular/core';
const API_URL = 'http://localhost:3000/api';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface LocationSuggestion {
  name: string;
  slug: string;
}

export interface PriceSummaryRow {
  segment: string;
  count: number;
  averagePrice: number;
  medianPrice: number;
  modePrice: number;
  fairPrice: number;
  averageSizeSqft: number | null;
}

export interface PropertyListing {
  id: number;
  ref: string;
  title: string;
  location: string;
  roomType: string;
  bedrooms: number;
  bathrooms: number;
  priceMonthly: number;
  priceYearly: number;
  sizeSqft: number;
  furnishing: string;
  link: string;
  originalType: string;
}

export interface ScrapeResponse {
  areaName: string;
  url: string;
  source: 'live' | 'cache';
  listingsCount: number;
  summary: PriceSummaryRow[];
  listings: PropertyListing[];
}

@Injectable({
  providedIn: 'root'
})
export class ApiService {
  private readonly http = inject(HttpClient);

  getSuggestions(query: string): Observable<LocationSuggestion[]> {
    return this.http.get<LocationSuggestion[]>(`${API_URL}/suggestions`, {
      params: { q: query }
    });
  }

  scrapeArea(target: string): Observable<ScrapeResponse> {
    return this.http.get<ScrapeResponse>(`${API_URL}/scrape`, {
      params: { target }
    });
  }

  exportToExcel(areaName: string, summary: PriceSummaryRow[], listings: PropertyListing[]): Observable<Blob> {
    return this.http.post(`${API_URL}/export`, { areaName, summary, listings }, {
      responseType: 'blob'
    });
  }
}

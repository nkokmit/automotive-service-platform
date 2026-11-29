"""Pydantic input schemas for all agent tools."""
from typing import Optional
from pydantic import BaseModel, Field


class SearchCarNewsInput(BaseModel):
    """Input for the search_car_news tool (news-service + Qdrant fallback)."""
    query: Optional[str] = Field(
        None,
        description="Search keyword in Vietnamese or English (leave empty to list latest/featured articles)",
    )
    featured: Optional[bool] = Field(
        None,
        description="Set True to fetch featured/highlighted news articles only",
    )
    category: Optional[str] = Field(
        None,
        description="Optional news category name or code (e.g. 'Bảo dưỡng', 'NEWS', 'MAINTENANCE')",
    )
    limit: int = Field(5, ge=1, le=20, description="Max number of results to return")
    collection: str = Field("car_news", description="Fallback Qdrant collection name")


class ReadNewsArticleInput(BaseModel):
    """Input for the read_news_article tool (news-service)."""
    slug: str = Field(
        ...,
        description="Article slug from search_car_news (e.g. 'bao-duong-dinh-ky-xe-o-to')",
    )


class SearchUsedCarsInput(BaseModel):
    """Input for the search_used_cars tool."""
    brand: Optional[str] = Field(None, description="Car brand/make e.g. Toyota, Honda")
    min_price: Optional[float] = Field(None, ge=0, description="Minimum price in VND")
    max_price: Optional[float] = Field(None, ge=0, description="Maximum price in VND")
    year_from: Optional[int] = Field(None, ge=1990, description="Minimum manufacture year")
    year_to: Optional[int] = Field(None, le=2030, description="Maximum manufacture year")
    limit: int = Field(10, ge=1, le=50, description="Max number of results")


class ListGarageServicesInput(BaseModel):
    """Input for the list_garage_services tool."""
    keyword: Optional[str] = Field(
        None,
        description="Optional keyword to filter services (e.g. 'thay dầu', 'phanh', 'lốp')",
    )


class CheckSlotsInput(BaseModel):
    """Input for the check_slots tool (booking-service)."""
    date: str = Field(..., description="Start date in YYYY-MM-DD format")
    to_date: Optional[str] = Field(
        None,
        description="Optional end date in YYYY-MM-DD format (defaults to `date`)",
    )
    service_ids: Optional[list[str]] = Field(
        None,
        description="List of service UUIDs from inventory-service",
    )
    service_names: Optional[list[str]] = Field(
        None,
        description="Service names/keywords (e.g. ['Thay dầu nhớt']) if service_ids are not yet known",
    )


class CreateBookingInput(BaseModel):
    """Input for the create_booking tool (booking-service)."""
    date: str = Field(..., description="Booking date in YYYY-MM-DD format")
    time_slot: str = Field(
        ...,
        description="Start time in HH:MM local time (e.g. '09:00', '14:30') or ISO-8601 timestamp",
    )
    license_plate: str = Field(
        ...,
        max_length=20,
        description="Vehicle license plate e.g. '51H-123.45'",
    )
    service_ids: Optional[list[str]] = Field(
        None,
        description="Ordered list of service UUIDs to book",
    )
    service_names: Optional[list[str]] = Field(
        None,
        description="Ordered list of service names/keywords if service_ids are not yet known",
    )
    notes: Optional[str] = Field(
        None,
        max_length=1000,
        description="Optional customer note for the garage/mechanic",
    )


class CancelBookingInput(BaseModel):
    """Input for the cancel_booking tool (booking-service)."""
    booking_id: str = Field(..., description="UUID of the booking to cancel")
    reason: Optional[str] = Field(None, description="Optional cancellation reason")


class RescheduleBookingInput(BaseModel):
    """Input for the reschedule_booking tool (booking-service)."""
    booking_id: str = Field(..., description="UUID of the booking to reschedule")
    date: str = Field(..., description="New booking date in YYYY-MM-DD format")
    time_slot: str = Field(
        ...,
        description="New start time in HH:MM local time (e.g. '09:00', '14:30') or ISO-8601 timestamp",
    )


class AnalyzeVehicleDamageInput(BaseModel):
    """Input for the analyze_vehicle_damage tool."""
    image_url: Optional[str] = Field(
        None,
        description="Public HTTP/HTTPS URL of the vehicle image. Leave None if the user already attached an image.",
    )
    image_base64: Optional[str] = Field(
        None,
        description="Base64-encoded image data. Leave None if the user already attached an image.",
    )
    vehicle_brand: Optional[str] = Field(
        None,
        description="Car brand/model mentioned by the user (e.g. 'Kia Morning', 'Toyota Vios', 'Mazda CX-5', 'Mercedes C200')",
    )
    vehicle_segment: Optional[str] = Field(
        None,
        description="Optional vehicle segment: economy | standard | suv_mpv | luxury",
    )


class LookupVehicleHistoryInput(BaseModel):
    """Input for the lookup_vehicle_and_service_history tool (customer-vehicle-service)."""
    license_plate: Optional[str] = Field(
        None,
        description="Vehicle license plate e.g. '51H-123.45' or '30H-111.22'",
    )
    customer_phone: Optional[str] = Field(
        None,
        description="Customer phone number e.g. '0901234567'",
    )
    customer_name: Optional[str] = Field(
        None,
        description="Customer full name e.g. 'Nguyễn Văn An'",
    )
    keyword: Optional[str] = Field(
        None,
        description="General search keyword (brand, model, VIN, or plate)",
    )


class RecordVehicleServiceHistoryInput(BaseModel):
    """Input for the record_vehicle_service_history tool (customer-vehicle-service)."""
    license_plate: str = Field(..., description="Vehicle license plate e.g. '51H-123.45'")
    make: Optional[str] = Field(None, description="Vehicle make/brand e.g. 'Toyota'")
    model: Optional[str] = Field(None, description="Vehicle model e.g. 'Vios'")
    model_year: Optional[int] = Field(None, description="Vehicle manufacture year e.g. 2022")
    odometer_km: Optional[int] = Field(None, ge=0, description="Current odometer reading in km e.g. 46000")
    summary: str = Field(..., description="Short summary of maintenance/repair performed e.g. 'Bảo dưỡng định kỳ 45.000 km'")
    description: Optional[str] = Field(None, description="Detailed description of parts/work performed")
    garage_name: Optional[str] = Field(None, description="Garage name where service was performed")
    customer_name: Optional[str] = Field(None, description="Customer name who brought the vehicle")
    customer_phone: Optional[str] = Field(None, description="Customer phone number")

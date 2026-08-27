from src.app import run_app
from src.depop_automation.create_draft import create_depop_draft  # kept for fallback
from src.grailed_automation.create_draft import create_grailed_draft
from src.earnings_automation.ebay.extract_title import extract_item_titles
from src.earnings_automation.ebay.earnings import match_title_in_sheet
from src.earnings_automation.ebay.extract_date import extract_dates
from src.earnings_automation.ebay.extract_price import price_extract
from src.earnings_automation.ebay.extract_shipping_paid import extract_shipping_paid_prices
from src.earnings_automation.ebay.extract_shipping_actual import extract_shipping_actual_prices
from src.earnings_automation.ebay.extract_fee import extract_fee_values
from src.earnings_automation.ebay.sheets import report_earnings
from src.vinted_queue import (
    enqueue_depop_draft,
    enqueue_facebook_draft,
    enqueue_vinted_draft,
    start_listing_queue_server,
    stop_listing_queue_server,
)

# Depop / Facebook / Vinted use the Chrome extension queue.
# Selenium draft helpers remain in the repo as fallbacks.

if __name__ == "__main__":
    start_listing_queue_server()
    try:
        run_app(
            create_depop_draft=enqueue_depop_draft,
            upload_earnings=report_earnings,
            create_facebook_draft=enqueue_facebook_draft,
            create_grailed_draft=create_grailed_draft,
            create_vinted_draft=enqueue_vinted_draft,
        )
    finally:
        stop_listing_queue_server()

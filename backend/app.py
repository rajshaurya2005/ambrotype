import os
import time
import base64
from collections import deque

from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.chrome.options import Options
from webdriver_manager.chrome import ChromeDriverManager
import tldextract


def setup_driver():
    options = Options()
    options.add_argument("--headless=new")
    options.add_argument("--window-size=1920,1080")
    options.add_argument("--force-device-scale-factor=1")
    options.add_argument("--disable-blink-features=AutomationControlled")
    options.add_argument("--hide-scrollbars")
    driver = webdriver.Chrome(service=Service(ChromeDriverManager().install()), options=options)
    
    # Force light mode to avoid dark-mode white text on light backgrounds
    driver.execute_cdp_cmd("Emulation.setEmulatedMedia", {
        "features": [{"name": "prefers-color-scheme", "value": "light"}]
    })
    return driver


def scroll_full_page(driver):
    height = driver.execute_script("return document.body.scrollHeight")
    step = 500
    for i in range(0, height, step):
        driver.execute_script(f"window.scrollTo(0, {i});")
        time.sleep(0.3)
    driver.execute_script("window.scrollTo(0, document.body.scrollHeight);")
    time.sleep(1)


def wait_full_load(driver, timeout=30):
    start = time.time()
    while time.time() - start < timeout:
        if driver.execute_script("return document.readyState") == "complete":
            break
        time.sleep(0.5)

    # Inject CSS to make animations/transitions instant
    driver.execute_script("""
        let style = document.createElement('style');
        style.innerHTML = `
            * {
                animation-duration: 0.001s !important;
                animation-delay: 0s !important;
                transition-duration: 0.001s !important;
                transition-delay: 0s !important;
            }
        `;
        document.head.appendChild(style);
    """)

    time.sleep(1)

    driver.execute_script("window.scrollTo(0, 0);")
    scroll_full_page(driver)
    time.sleep(1)

    driver.execute_script("""
        document.querySelectorAll('img').forEach(img => {
            img.loading = 'eager';
            if (img.dataset.src) img.src = img.dataset.src;
        });
    """)

    driver.execute_script("""
        let elems = document.querySelectorAll('*');
        elems.forEach(el => {
            let style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                el.style.position = 'static';
            }
        });
    """)


def save_fullpage_screenshot(driver, path):
    # Get the true dimensions
    width = driver.execute_script("return document.documentElement.scrollWidth")
    height = driver.execute_script("return document.documentElement.scrollHeight")
    
    # Resize the actual window so everything is in the viewport
    # This triggers all IntersectionObservers for lazy loading and scroll animations
    driver.set_window_size(width, height)
    
    # Wait a bit for any newly triggered animations/images to load
    time.sleep(2)
    
    result = driver.execute_cdp_cmd("Page.captureScreenshot", {
        "format": "png",
        "captureBeyondViewport": True,
        "fromSurface": True
    })
    
    with open(path, "wb") as f:
        f.write(base64.b64decode(result['data']))


def get_internal_links(driver, base_domain):
    anchors = driver.find_elements("tag name", "a")
    links = set()
    for a in anchors:
        try:
            href = a.get_attribute("href")
            if not href:
                continue
            extracted = tldextract.extract(href)
            domain = f"{extracted.domain}.{extracted.suffix}"
            if domain == base_domain:
                links.add(href.split("#")[0])
        except:
            continue
    return links


def discover_pages(start_url, max_pages=50, progress_callback=None):
    """Crawl a website BFS-style and return a list of discovered internal URLs (up to max_pages)."""
    extracted = tldextract.extract(start_url)
    base_domain = f"{extracted.domain}.{extracted.suffix}"

    driver = setup_driver()

    visited = set()
    discovered = []
    queue = deque([start_url])

    while queue and len(discovered) < max_pages:
        url = queue.popleft()
        if url in visited:
            continue

        print(f"[discover {len(discovered)+1}] Visiting: {url}")

        if progress_callback:
            progress_callback(len(discovered), max_pages, url, "scanning")

        try:
            driver.get(url)
            # Wait for page to load (lighter version - no full scroll needed for link discovery)
            start = time.time()
            while time.time() - start < 15:
                if driver.execute_script("return document.readyState") == "complete":
                    break
                time.sleep(0.3)
            time.sleep(0.5)

            visited.add(url)
            discovered.append(url)

            if progress_callback:
                progress_callback(len(discovered), max_pages, url, "found")

            for link in get_internal_links(driver, base_domain):
                if link not in visited and link not in [u for u in queue]:
                    queue.append(link)

        except Exception as e:
            print(f"Discovery error on {url}: {e}")
            visited.add(url)
            if progress_callback:
                progress_callback(len(discovered), max_pages, url, f"error: {e}")

    driver.quit()
    if progress_callback:
        progress_callback(len(discovered), max_pages, "", "done")
    print(f"\nDiscovery done. Found {len(discovered)} pages.")
    return discovered


import re
from urllib.parse import urlparse

def url_to_filename(url):
    parsed = urlparse(url)
    path = parsed.path.strip('/')
    if not path:
        return "index"
    # Replace any character that is not alphanumeric, a dash, or an underscore with an underscore
    clean_path = re.sub(r'[^a-zA-Z0-9\-_]', '_', path)
    # Condense consecutive underscores
    clean_path = re.sub(r'_+', '_', clean_path)
    return clean_path[:60]


def crawl_and_capture(urls, output_dir="screenshots", progress_callback=None):
    """Capture full-page screenshots for a given list of URLs."""
    os.makedirs(output_dir, exist_ok=True)

    driver = setup_driver()
    total = len(urls)
    count = 0

    for url in urls:
        print(f"[{count+1}/{total}] Capturing: {url}")

        if progress_callback:
            progress_callback(count, total, url, "capturing")

        try:
            driver.get(url)
            wait_full_load(driver)

            slug = url_to_filename(url)
            filename = f"{count+1:02d}_{slug}.png"
            filepath = os.path.join(output_dir, filename)
            save_fullpage_screenshot(driver, filepath)

            count += 1

            if progress_callback:
                progress_callback(count, total, url, "captured")

        except Exception as e:
            print(f"Error capturing {url}: {e}")
            count += 1
            if progress_callback:
                progress_callback(count, total, url, f"error: {e}")

    driver.quit()
    if progress_callback:
        progress_callback(count, total, "", "done")
    print(f"\nDone. Captured {count} pages.")


if __name__ == "__main__":
    url = input("Enter website URL: ").strip()
    pages = discover_pages(url)
    if pages:
        crawl_and_capture(pages)
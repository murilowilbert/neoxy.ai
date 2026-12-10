import qrcode
import os
import tempfile
import re
import subprocess

from fastapi import Request

from app.models.prescription import Prescription
from app.models.user import User


# Generate the prescription PDF
def generate_prescription_pdf(
    request: Request, prescription: Prescription, user: User
) -> str:
    template = replace_tags(get_template(), prescription, user)

    prescription_dir = get_prescription_dir(prescription.id)
    prescription_tex = os.path.join(prescription_dir, "prescription.tex")
    with open(prescription_tex, "w", encoding="utf-8") as f:
        f.write(template)

    generate_qrcode(request, prescription_dir, prescription.id)
    run_pdflatex(prescription_dir, prescription_tex)

    return os.path.join(prescription_dir, "prescription.pdf")


# Return the LaTeX template
def get_template():
    base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    template_path = os.path.join(base_dir, "resources", "prespriction_layout.tex")

    with open(template_path, "r", encoding="utf-8") as f:
        template = f.read()

    return template


# Replace placeholders in the LaTeX template with actual values
def replace_tags(template: str, prescription: Prescription, user: User):
    template = template.replace("@TUTOR@NAME@", escape_latex(prescription.tutor_name))
    template = template.replace("@PET@NAME@", escape_latex(prescription.pet_name))
    template = template.replace("@SPECIES@", escape_latex(prescription.species))
    template = template.replace("@BREED@", escape_latex(prescription.breed))
    template = template.replace("@AGE@", str(prescription.age))
    template = template.replace("@WEIGHT@", str(prescription.pet_weight))
    template = template.replace("@INSTRUCTION@", escape_latex(prescription.instruction))
    template = template.replace("@VETERINARIAN@NAME@", escape_latex(user.full_name))
    return template


# Escape LaTeX special characters
def escape_latex(text: str) -> str:
    replacements = {
        "\\": "\\textbackslash{}",
        "&": "\\&",
        "%": "\\%",
        "$": "\\$",
        "#": "\\#",
        "_": "\\_",
        "{": "\\{",
        "}": "\\}",
        "~": "\\textasciitilde{}",
        "^": "\\textasciicircum{}",
    }

    pattern = re.compile("|".join(re.escape(key) for key in replacements.keys()))
    return pattern.sub(lambda match: replacements[match.group()], text)


# Generate the prescription PDF from a LaTeX file
def run_pdflatex(prescription_dir: str, prescription_tex: str):
    subprocess.run(
        [
            "pdflatex",
            "-interaction=nonstopmode",
            "-halt-on-error",
            f"-output-directory={prescription_dir}",
            prescription_tex,
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL
    )


# Generate the QRCode to validation url
def generate_qrcode(request: Request, prescription_dir: str, prescription_id: str):
    base_url = str(request.base_url).rstrip("/")
    link = f"{base_url}/validator/{prescription_id}"
    save_qrcode_in_disk(link, prescription_dir)


# Returns the prescription directory
def get_prescription_dir(prescription_id: str):
    temp_dir = tempfile.gettempdir()
    target_dir = os.path.join(temp_dir, "medpet", prescription_id)
    os.makedirs(target_dir, exist_ok=True)
    return target_dir


# Save the QRCode in disk
def save_qrcode_in_disk(link: str, prescription_dir: str):
    path = os.path.join(prescription_dir, "qrcode.png")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img = qrcode.make(link)
    img.save(path, format="PNG")
